// tools/pokemonTactics_story_autoplay.mjs -- A STORY PLAYED BY A PLAYER: every chapter of a zone's story, from where the run stands to the end (or a
// named chapter), through the game's own entry points only (the story driver of pokemonTactics_story_lib.mjs: G.press / G.tick).
//
//   const P = createAutoplay(G, d, zone, beatFile, { log, fieldScripts, onChapter, onCard, onBeat, connections, heal })   connections: town.js mapConnections;
//      onCard(chapterId, d) before a chapter card is played through, onBeat(beatId, d) once a beat the player fired is seen, onMsg(beatId, d) at the
//      beat's first ROM message box
//   P.play({ stopAt, guard }) -> { done, chapter, cleared, log: [line] }
//
// What the player does, chapter by chapter (the beat file's order is the order played; optional beats are left alone):
//   - a world-map chapter (walk: false): the node of the next stage, its STAGE row, the fight;
//   - a walk chapter: each beat whose `requires` are seen, in order -- the walker goes to the beat's map through the chapter's area (warps and map
//     connections), then fires the beat's ROM trigger: talks to its object (across a counter too), steps on its coord tile, reads its sign, or
//     re-enters the map for a map script. A beat's `answers` (VM results, 1 YES) answer its yes / no boxes in order (Goldenrod's Radio Quiz).
//   - what stands in the way is played as a player would: a field obstacle (`fieldScripts`: the ROM's Cut tree / Strength boulder / Rock Smash rock
//     object scripts) is talked to and its YES taken; a floor the walker cannot cross is ridden through its step triggers (Azalea Gym's minecart
//     switches); a step trigger whose ROM var is not yet right is reached by talking to the objects of the beats it requires (Ilex Forest's
//     Farfetch'd herding) -- each a breadth-first search over the game's own states, the model put back after every dead end;
//   - every battle handed off is fought with the suite's player (d.fight); every card and scene is played through with A.
// A search that steps back restores the model, the effects and the recording (d.rec) together, so a recorded play replays on the page.
// The walker (d.path) is wrapped to step around a warp that leads back onto its own map (a pit of a maze floor).
// Pure test code: nothing here is shipped.

const J = JSON.stringify;
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const SIDES = [['up', [0, 1]], ['down', [0, -1]], ['left', [1, 0]], ['right', [-1, 0]]];   // face `dir` from the tile at object + [dx, dy]

import { centerHeal } from './pokemonTactics_story_lib.mjs';
export function createAutoplay(G, d, zone, bf, { log: log0 = null, fieldScripts = [], onChapter = null, onCard = null, onBeat = null, onMsg = null, connections = () => [], heal = true } = {}) {
  const R = G.regions[zone], M = R.storyMode, W = R.world, rom = R.kit.rom, ops = M.ops;
  const lines = [];
  // heal: the party is healed before every fight (what a player does at the Centers the world map has; the story is under test, not the battles)
  const fight = () => { if (heal && d.c.run) for (const m of d.c.run.roster) centerHeal(G, zone, m); return d.fight(); };   // (merge) + PP and status ([t5] 'carry')
  const log = (...a) => { const s = a.map((x) => (typeof x === 'string' ? x : J(x))).join(' '); lines.push(s); if (log0) log0(s); };
  const FIELD = new Set(fieldScripts.map((a) => (a | 0x08000000) >>> 0));
  const mk = () => (d.c.ow ? d.c.ow.map.group + '.' + d.c.ow.map.num : d.c.scene);
  const snap = () => ({ c: structuredClone(d.c), fx: d.fx.length, frames: d.frames, rec: d.rec ? d.rec.length : 0 });
  const back = (s) => { d.c = structuredClone(s.c); d.fx.length = s.fx; d.frames = s.frames; if (d.rec) d.rec.length = s.rec; };
  const mapOf = () => W.map(d.c.ow.map.group, d.c.ow.map.num);
  const free = (x, y) => { const m = mapOf(), t = d.c.ow.tiles && d.c.ow.tiles[x + ',' + y]; return m.inside(x, y) && !(t ? t.c : m.collision[y * m.width + x]); };   // [story:johto-rockets] a ROM setmetatile overrides the map
  const occupied = (x, y) => d.c.ow.objs.some((o) => o.vis && !o.hidden && o.x === x && o.y === y);
  const canReach = (x, y, adj) => (!adj ? !!d.path(x, y) : Object.values(DIRS).some(([dx, dy]) => free(x + dx, y + dy) && !occupied(x + dx, y + dy) && !!d.path(x + dx, y + dy)));
  let fights = 0;
  // onMsg(beatId, d): the first ROM message box of the beat being played, while it waits for A (the picture of the scene, not of the map after it)
  let curBeat = null, msgShot = false;
  const scene0 = d.scene;
  d.scene = (answer = null, max = 30000, onFrame = null) => scene0(answer, max, (i) => {
    if (onFrame) onFrame(i);
    if (onMsg && curBeat && !msgShot) { const v = d.view().ow; if (v && v.msg && v.msg.waiting) { msgShot = true; onMsg(curBeat, d); } }
  });
  // the walker re-plans after every step that did not land where the plan said (a warp onto its own spot, an object in the way): d.go's blind
  // replay of a plan would walk on from the wrong tile (into a pit of a maze floor)
  d.go = (tx, ty) => {
    d.idle();
    const m0 = mk();
    for (let n = 0; n < 400; n++) {
      if (!d.c.ow) return 'scene';
      if (d.c.ow.player.x === tx && d.c.ow.player.y === ty) return 'there';
      const p = d.path(tx, ty); if (!p) return 'nopath';
      if (!p.length) return 'there';
      const [dx, dy] = DIRS[p[0]], want = [d.c.ow.player.x + dx, d.c.ow.player.y + dy];
      d.press(p[0]); d.idle(40);
      for (let i = 0; i < 40 && d.c.scene === 'ow' && d.c.ow.player.walk; i++) d.tick();
      if (d.c.scene !== 'ow') return 'scene';
      if (d.running()) return 'script';
      if (mk() !== m0) { d.idle(); return 'map'; }
      if (d.c.ow.player.x !== want[0] || d.c.ow.player.y !== want[1]) {
        d.idle(); for (let i = 0; i < 80 && d.c.ow && (d.c.ow.pending || d.c.ow.fade.level !== d.c.ow.fade.target); i++) d.tick();
        if (Math.abs(d.c.ow.player.x - want[0]) + Math.abs(d.c.ow.player.y - want[1]) > 2) return 'warped';   // a warp within the map took the player
      }
    }
    return 'stuck';
  };
  // a warp back onto its own map is a trap the player walks around (Morty's Gym: the invisible floor's pits send you back to the door)
  const path0 = d.path;
  d.path = (tx, ty) => {
    const o = d.c.ow; if (!o) return path0(tx, ty);
    // a warp onto another warp of its own map is never walked across by a plan: a pit lands on the door's spot (Morty's Gym), a stair lands on
    // another floor of the same map (the Lighthouse; taken on purpose by viaWarps); the spot itself (a warp onto itself) is floor
    const ws = mapOf().events.warps;
    const traps = ws.filter((w, i) => w.destGroup === o.map.group && w.destNum === o.map.num && w.warpId !== i && !(w.x === tx && w.y === ty));
    if (!traps.length) return path0(tx, ty);
    const fake = traps.map((w, i) => ({ id: 800 + i, x: w.x, y: w.y, vis: true, hidden: false }));
    o.objs.push(...fake); try { return path0(tx, ty); } finally { o.objs.splice(o.objs.length - fake.length, fake.length); }
  };

  /** everything the game shows after an action: battles fought, cards and scenes played -> 'idle' | 'lost' | the scene */
  function after() {
    for (let i = 0; i < 40; i++) {
      const sc = d.c.scene;
      if (sc === 'deploy') { const r = fight(); fights++; log('   fight', r, 'cleared', d.c.run && d.c.run.cleared); if (r !== 'won') return 'lost'; continue; }
      if (sc === 'card') { if (onCard) { d.tick(30); onCard(d.S() && d.S().chapterId, d); } d.card(); continue; }
      if (sc === 'ow') { const r = d.scene(); if (r === 'idle') return 'idle'; continue; }
      return sc;
    }
    return d.c.scene;
  }

  /** (the full merge: story x ow-sight) a trainer who spotted the player on the way to a warp: the battle is played (after) and the way taken again,
   *  as a player would (the Rocket Hideout B2F's grunt on the way to the B3F door's side; the search had taken the battle for a dead end) */
  function spotted(here, again) {
    if (!d.c.ow || d.c.scene === 'ow' || mk() !== here) return;
    if (after() === 'idle' && d.c.ow && d.c.scene === 'ow' && mk() === here) { const r = again(); if (r === 'script' || r === 'scene') after(); }
  }
  /** reach map g.n inside `area`: a depth-first search over warps and map connections, nearest first (the model put back after a dead end) */
  function reach(g, n, area) {
    const target = g + '.' + n; if (mk() === target) return true;
    const inA = (k) => area.some((a) => a[0] + '.' + a[1] === k);
    const nb = (gg, nn) => {
      const m = W.map(gg, nn), out = [];
      m.events.warps.forEach((w, i) => out.push({ k: w.destGroup + '.' + w.destNum, warp: i }));
      for (const c of connections(rom, ops, gg, nn)) out.push({ k: c.group + '.' + c.num, dir: c.dir });
      return out.filter((o) => inA(o.k));
    };
    const all = area.map((a) => a[0] + '.' + a[1]), dist = new Map([[target, 0]]);
    for (let it = 0; it < 16; it++) for (const k of all) for (const o of nb(...k.split('.').map(Number))) if (dist.has(o.k)) { const v = dist.get(o.k) + 1; if (!dist.has(k) || dist.get(k) > v) dist.set(k, v); }
    const tried = new Set();
    const dfs = (lvl) => {
      if (mk() === target) return true;
      if (lvl === 0 || !d.c.ow || d.c.scene !== 'ow') return false;
      const here = mk();
      const hops = nb(d.c.ow.map.group, d.c.ow.map.num).filter((o) => dist.has(o.k) && dist.get(o.k) <= (dist.has(here) ? dist.get(here) : 99)).sort((a, b) => dist.get(a.k) - dist.get(b.k));
      for (const h of hops) {
        const key = lvl + here + '@' + d.c.ow.player.x + ',' + d.c.ow.player.y + J(h); if (tried.has(key)) continue; tried.add(key);
        const s = snap();
        let r;
        if (h.dir) r = d.exit(h.dir); else { const w = mapOf().events.warps[h.warp]; ride(w.x, w.y, true); r = d.enter(w); }
        if (r === 'script' || r === 'scene') after(); else spotted(here, () => (h.dir ? d.exit(h.dir) : d.enter(mapOf().events.warps[h.warp])));
        if (mk() !== here && dfs(lvl - 1)) return true;
        if (d.c.scene === 'ow' && mk() === target) return true;
        back(s);
      }
      return false;
    };
    return dfs(8);
  }

  /** [story:johto-rockets] (x, y) on map g.n, in a part of that map its own floor does not join to where the player stands (the Rocket Hideout:
   *  B3F's rooms are joined only through B2F's stairs): a depth-first search over the warps to the chapter's other maps and back onto g.n, until
   *  (x, y) is in the walker's reach (the model put back after every dead end) */
  function reachTile(g, n, x, y, adj, area, depth = 6) {
    const target = g + '.' + n, inA = (k) => area.some((a) => a[0] + '.' + a[1] === k);
    const ok = () => mk() === target && d.c.scene === 'ow' && canReach(x, y, adj);
    const tried = new Set();
    const dfs = (lvl) => {
      if (ok()) return true;
      if (lvl === 0 || !d.c.ow || d.c.scene !== 'ow') return false;
      const here = mk(), ws = mapOf().events.warps;
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i], dk = w.destGroup + '.' + w.destNum;
        if (dk === here || !inA(dk) || !canReach(w.x, w.y, true)) continue;
        const key = lvl + here + '@' + d.c.ow.player.x + ',' + d.c.ow.player.y + '#' + i; if (tried.has(key)) continue; tried.add(key);
        const s = snap();
        const r = d.enter(w); if (r === 'script' || r === 'scene') after(); else spotted(here, () => d.enter(w));
        if (mk() !== here && dfs(lvl - 1)) return true;
        back(s);
      }
      return false;
    };
    return dfs(depth);
  }

  let ANS = null;   // the beat's `answers` (VM results: 1 YES, 0 NO) -> the cursor to put on (0 YES), one per yes / no box
  const ansFn = () => {
    if (!ANS) return null;
    let k = 0, pend = null; const a = ANS;
    // [story:johto-rockets] a list (multichoice) takes the next answer as its row (the VM result IS the row: the Elder's quiz)
    return (ch) => { if (ch.kind !== 'yesno' && ch.kind !== 'multi') return ch.cur; if (pend === null) pend = k < a.length ? (ch.kind === 'yesno' ? 1 - a[k++] : a[k++]) : ch.cur; const w = pend; if (ch.cur === w) pend = null; return w; };
  };
  /** talk to object `id`: from a free tile beside it, or across a counter */
  function talkTo(id) {
    const af = ansFn();
    const o = d.c.ow.objs.find((q) => q.id === id); if (!o) return 'noobject';
    for (const [dir, [dx, dy]] of SIDES) {
      if (!free(o.x + dx, o.y + dy) || !d.path(o.x + dx, o.y + dy)) continue;
      const r = d.walk(o.x + dx, o.y + dy); if (r !== 'there') return r;
      d.face(dir); d.press('a'); return d.scene(af);
    }
    const m = mapOf();
    for (const [dir, [dx, dy]] of SIDES) {
      const cx = o.x + dx, cy = o.y + dy; if (!m.inside(cx, cy) || m.behavior[cy * m.width + cx] !== ops.counterBehavior) continue;
      if (!free(o.x + 2 * dx, o.y + 2 * dy) || !d.path(o.x + 2 * dx, o.y + 2 * dy)) continue;
      const r = d.walk(o.x + 2 * dx, o.y + 2 * dy); if (r !== 'there') return r;
      d.face(dir); d.press('a'); return d.scene(af);
    }
    return 'nopath';
  }
  /** field obstacles in the way: each reachable one talked to, YES taken (the ROM's own field-move script decides) */
  function clearFor(x, y, adj) {
    // [story:johto-rockets] begin -- an obstacle whose script carries the player across it (Dragon's Den's whirlpools: applymovement in the facing
    // direction): each side of each one tried from the same start, kept only when it puts (x, y) in reach
    {
      const evs = mapOf().events.objects, orig = snap();
      const obs = d.c.ow.objs.filter((o) => o.vis && !o.hidden && FIELD.has(((evs.find((e) => e.localId === o.id) || {}).script) >>> 0)).map((o) => ({ id: o.id, x: o.x, y: o.y }));
      for (const o of obs) for (const [dir, [dx, dy]] of SIDES) {
        back(orig);
        const sx = o.x + dx, sy = o.y + dy;
        if (!free(sx, sy) || !d.path(sx, sy) || d.walk(sx, sy) !== 'there') continue;
        d.face(dir); d.press('a'); d.scene((ch) => (ch.kind === 'yesno' ? 0 : ch.cur));
        if (canReach(x, y, adj)) { log('   field obstacle', o.id, o.x + ',' + o.y, 'from', dir, '->', d.where()); return true; }
      }
      back(orig);
    }
    // [story:johto-rockets] end
    for (let round = 0; round < 6 && !canReach(x, y, adj); round++) {
      const evs = mapOf().events.objects;
      const obs = d.c.ow.objs.filter((o) => o.vis && !o.hidden && FIELD.has(((evs.find((e) => e.localId === o.id) || {}).script) >>> 0));
      let any = false;
      for (const o of obs) {
        if (!Object.values(DIRS).some(([dx, dy]) => free(o.x + dx, o.y + dy) && !!d.path(o.x + dx, o.y + dy))) continue;
        const at = o.x + ',' + o.y, r = d.talk(o.id, (ch) => (ch.kind === 'yesno' ? 0 : ch.cur));
        log('   field obstacle', o.id, at, '->', r); any = true;
        if (canReach(x, y, adj)) return true;
      }
      if (!any) break;
      if (pushFor(x, y, adj)) return true;
    }
    return canReach(x, y, adj);
  }
  /** Strength used (ops.strength.flag set by the boulder's own script): a breadth-first search over boulder pushes (stand behind a boulder, step
   *  into it) until (x, y) is in reach */
  function pushFor(x, y, adj) {
    const SG = ops.strength; if (!SG || !d.S().flags[SG.flag]) return false;
    const bould = () => d.c.ow.objs.filter((o) => o.vis && !o.hidden && SG.gfx.includes(o.gfx));
    if (!bould().length) return false;
    const key = () => J(bould().map((o) => [o.id, o.x, o.y]));
    const orig = snap(), seen = new Set([key()]); let layer = [snap()];
    for (let depth = 0; depth < 6 && layer.length; depth++) {
      const next = [];
      for (const st of layer) {
        back(st);
        for (const b of bould().map((o) => ({ id: o.id }))) for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
          back(st);
          const o = d.c.ow.objs.find((q) => q.id === b.id), sx = o.x - dx, sy = o.y - dy;
          if (!free(sx, sy) || !d.path(sx, sy) || d.go(sx, sy) !== 'there') continue;
          const before = o.x + ',' + o.y; d.press(dir); d.idle(40);   // a press walks at once (town.js: no turn in place), so it pushes
          const moved = d.c.ow.objs.find((q) => q.id === b.id);
          if (!moved || moved.x + ',' + moved.y === before) continue;
          if (canReach(x, y, adj)) { log('   pushed', b.id, dir, 'to', moved.x + ',' + moved.y); return true; }
          const k = key(); if (!seen.has(k)) { seen.add(k); next.push(snap()); }
        }
      }
      layer = next;
    }
    back(orig); return false;
  }
  function pathAvoid(tx, ty, avoid) {
    const o = d.c.ow, fake = avoid.filter(([x, y]) => !(x === tx && y === ty)).map(([x, y], i) => ({ id: 900 + i, x, y, vis: true, hidden: false }));
    o.objs.push(...fake); const p = d.path(tx, ty); o.objs.splice(o.objs.length - fake.length, fake.length); return p;
  }
  function stepTo(p) { for (const dir of p) { d.press(dir); d.idle(40); for (let i = 0; i < 40 && d.c.scene === 'ow' && d.c.ow.player.walk; i++) d.tick(); if (d.c.scene !== 'ow' || d.running()) return 'script'; } return 'there'; }
  /** take a warp that lands on another warp of this map (a stair to another floor): walk onto it, or onto it then toward its wall -> moved? */
  function useWarp(w) {
    const at = () => d.c.ow.player.x + ',' + d.c.ow.player.y, s0 = snap(), from = at();
    const r = d.go(w.x, w.y);
    if (r === 'warped' || (d.c.ow && at() !== from && at() !== w.x + ',' + w.y && r !== 'nopath')) return true;
    if (r === 'there') for (const dir of Object.keys(DIRS)) { const s1 = snap(); d.step(dir); if (d.c.ow && Math.abs(d.c.ow.player.x - w.x) + Math.abs(d.c.ow.player.y - w.y) > 1) return true; back(s1); }
    back(s0); return false;
  }
  /** (x, y) on another floor of the same map: a breadth-first search over its stairs (warps onto the map's own warps) */
  function viaWarps(x, y, adj) {
    const o = d.c.ow, ws = mapOf().events.warps.map((w, i) => ({ ...w, i })).filter((w) => w.destGroup === o.map.group && w.destNum === o.map.num && w.warpId !== w.i);
    if (!ws.length) return false;
    const orig = snap(), seen = new Set([d.where()]); let layer = [snap()];
    for (let depth = 0; depth < 10 && layer.length; depth++) {
      const next = [];
      for (const st of layer) for (const w of ws) {
        back(st);
        if (!d.path(w.x, w.y)) continue;
        if (!useWarp(w)) continue;
        if (canReach(x, y, adj)) return true;
        const k = d.where(); if (!seen.has(k)) { seen.add(k); next.push(snap()); }
      }
      layer = next;
    }
    back(orig); return false;
  }
  /** (x, y) out of the walker's reach: field obstacles cleared, else the map's stairs taken, else its step triggers ridden (a breadth-first search
   *  over where each lands) */
  function ride(x, y, adj) {
    if (canReach(x, y, adj)) return true;
    if (clearFor(x, y, adj)) return true;
    if (viaWarps(x, y, adj)) return true;
    const m = mapOf(), mk0 = mk(), cs = m.events.coords.map((c) => [c.x, c.y]);
    if (!cs.length) return false;
    const orig = snap(), q = [snap()], seen = new Set([d.where()]);
    while (q.length) {
      const st = q.shift();
      for (const [cx, cy] of cs) for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
        back(st);
        const p = pathAvoid(cx - dx, cy - dy, cs); if (!p) continue;
        if (stepTo(p) !== 'there') continue;
        const k0 = J(d.S().vars) + J(d.c.ow.tiles);
        d.press(dir); for (let i = 0; i < 40 && d.c.scene === 'ow' && d.c.ow.player.walk; i++) d.tick();
        if (!d.running() && J(d.S().vars) + J(d.c.ow.tiles) === k0) continue;   // [story:johto-rockets] a trigger with no message (Blackthorn Gym's floor) is done already: its tiles / vars tell
        d.scene(); if (mk() !== mk0) continue;
        if (canReach(x, y, adj)) return true;
        const w = d.where(); if (!seen.has(w)) { seen.add(w); q.push(snap()); }
      }
    }
    back(orig);
    return false;
  }
  /** a goal reached by talking to `objIds` (each from each side): a breadth-first search over the ROM vars and those objects' places */
  function puzzle(objIds, goal, maxDepth = 8) {
    if (goal()) return true;
    const orig = snap(), key = () => J(d.S().vars) + J(d.c.ow.objs.filter((o) => objIds.includes(o.id) && o.vis && !o.hidden).map((o) => [o.id, o.x, o.y]));
    let layer = [snap()]; const seen = new Set([key()]);
    for (let depth = 0; depth < maxDepth && layer.length; depth++) {
      const next = [];
      for (const st of layer) for (const id of objIds) for (const [dir, [dx, dy]] of SIDES) {
        back(st);
        const o = d.c.ow.objs.find((q) => q.id === id); if (!o || !o.vis || o.hidden) continue;
        if (!free(o.x + dx, o.y + dy) || !d.path(o.x + dx, o.y + dy)) continue;
        if (d.walk(o.x + dx, o.y + dy) !== 'there') continue;
        d.face(dir); d.press('a'); d.scene();
        if (goal()) return true;
        const k = key(); if (!seen.has(k)) { seen.add(k); next.push(snap()); }
      }
      layer = next;
    }
    back(orig); return false;
  }
  const varOf = (v) => ((d.S().vars[v] | 0) & 0xffff);
  function trigger(b, t, area) {
    const ev = W.map(b.map.group, b.map.num).events;
    if ('coord' in t) {
      const ce = ev.coords[t.coord];
      if (ce.trigger && varOf(ce.trigger) !== (ce.index & 0xffff)) {
        const objs = bf.chapters.flatMap((c) => c.beats).filter((q) => (b.requires || []).includes(q.id) && q.map.group === b.map.group && q.map.num === b.map.num)
          .flatMap((q) => [q.trigger, ...(q.alt || [])]).filter((x) => 'object' in x).map((x) => x.object);
        log('   puzzle', objs, puzzle(objs, () => varOf(ce.trigger) === (ce.index & 0xffff)), d.where());
      }
    }
    const p = 'object' in t ? (() => { const o = d.c.ow.objs.find((q) => q.id === t.object); return o ? [o.x, o.y, true] : null; })()
      : 'coord' in t ? [ev.coords[t.coord].x, ev.coords[t.coord].y, false] : 'bg' in t ? [ev.bgs[t.bg].x, ev.bgs[t.bg].y + 1, false] : null;
    if (p) ride(p[0], p[1], p[2]);
    if (p && !canReach(p[0], p[1], p[2])) log('   round trip', reachTile(b.map.group, b.map.num, p[0], p[1], p[2], area), d.where());   // [story:johto-rockets]
    if ('object' in t) { const o = d.c.ow.objs.find((q) => q.id === t.object); if (!o || !o.vis || o.hidden) return 'noobj'; return talkTo(t.object); }
    if ('coord' in t) {   // [story:johto-rockets] the beat's answers for a step trigger's choices too (d.walk answers with the cursor)
      const af = ansFn();
      for (let k = 0; k < 6; k++) { const r = d.go(ev.coords[t.coord].x, ev.coords[t.coord].y); if (r !== 'script') return r; if (d.scene(af) !== 'idle') return 'scene'; }
      return 'script';
    }
    if ('bg' in t) { const bg = ev.bgs[t.bg]; const r = d.walk(bg.x, bg.y + 1); if (r !== 'there') return r; d.face('up'); d.press('a'); return d.scene(); }
    if ('mapScript' in t) { if (mk() === b.map.group + '.' + b.map.num) { d.enter(ev.warps[0]); after(); reach(b.map.group, b.map.num, area); } return 'mapscript'; }
    return '?';
  }

  /** play on: chapter after chapter, until the story is done, `stopAt` (a chapter id) opens, or nothing can be played */
  function play({ stopAt = null, guard = 600 } = {}) {
    let last = null;
    for (let g = 0; g < guard; g++) {
      after();
      const S = d.S(), cid = S && S.chapterId;
      if (!cid) { log('story done, cleared', d.c.run && d.c.run.cleared); return { done: true, chapter: null, cleared: d.c.run && d.c.run.cleared, log: lines, fights }; }
      if (stopAt && cid === stopAt) return { done: false, chapter: cid, cleared: d.c.run && d.c.run.cleared, log: lines, fights };
      const c = bf.chapters.find((x) => x.id === cid);
      if (cid !== last) { last = cid; if (onChapter) onChapter(cid, d); }
      log('== chapter', cid, d.c.scene, d.where(), 'cleared', d.c.run && d.c.run.cleared);
      if (d.c.scene === 'world') {
        if (!c.walk) {
          const k = d.c.run.cleared, st = c.stages.find((sid) => R.story.stages.findIndex((x) => x.entry.id === sid) === k);
          const node = st && R.region.nodes.find((n) => n.stages.includes(R.story.stages.findIndex((x) => x.entry.id === st)));
          const r = node && d.node(node.id, (row) => row.id === 'stage' && row.stage === k);
          log('  world stage', st, node && node.id, !!r);
          if (!r) break;
          log('   fight', fight(), 'cleared', d.c.run.cleared); fights++;
          for (let i = 0; i < 50 && d.c.scene === 'card'; i++) { d.tick(); d.press('a'); }
          continue;
        }
        const r = d.node(c.node, (row) => row.id === 'story'); log('  enter node', c.node, !!r);
        if (!r) break;
        d.card(); continue;
      }
      if (d.c.scene !== 'ow') { log('scene', d.c.scene); break; }
      let progressed = false;
      for (const b of c.beats) {
        if (b.optional || d.S().seen.includes(b.id)) continue;
        if ((b.requires || []).some((r) => !d.S().seen.includes(r))) continue;
        if (!reach(b.map.group, b.map.num, c.area)) { log('  cannot reach', b.id, b.map.group + '.' + b.map.num, 'from', d.where()); continue; }
        ANS = b.answers || null; curBeat = b.id; msgShot = false;
        for (const t of [b.trigger, ...(b.alt || [])]) {
          if (d.S().seen.includes(b.id)) break;
          const r = trigger(b, t, c.area), a = after();
          log('  beat', b.id, t, '->', r, a, 'seen', d.S().seen.includes(b.id), d.where());
          if (onBeat && d.S().seen.includes(b.id)) onBeat(b.id, d);
          if (d.S().chapterId !== cid) break;
        }
        ANS = null; curBeat = null;
        // a battle beat won through another trainer of its stage: the beat's own trainer is talked to after it (a Gym Leader's badge scene)
        if (b.kind === 'battle' && 'object' in b.trigger && d.S().seen.includes(b.id) && d.S().chapterId === cid && d.c.scene === 'ow' && mk() === b.map.group + '.' + b.map.num) {
          const o = d.c.ow.objs.find((q) => q.id === b.trigger.object);
          if (o && o.vis && !o.hidden) { ride(o.x, o.y, true); log('  after', b.id, 'talk', b.trigger.object, '->', talkTo(b.trigger.object), after(), d.where()); }
        }
        progressed = true;
        break;
      }
      if (!progressed) { log('nothing to play in', cid, 'last seen', d.S().seen.slice(-4)); break; }
    }
    const S = d.S();
    return { done: false, chapter: S && S.chapterId, cleared: d.c.run && d.c.run.cleared, log: lines, fights };
  }
  return { play, after, reach, talkTo, log: lines };
}
