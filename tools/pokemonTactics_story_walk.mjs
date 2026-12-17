// tools/pokemonTactics_story_walk.mjs -- A PLAYER WHO WALKS THE STORY (TEST-ONLY), over pokemonTactics_story_lib.mjs's driver: every step a key press
// or a tick through the game's own entry points. It routes over the chapter's area as a graph of (map, the part of it a walker reaches) joined by
// warps and connections -- so a city split by a ledge or a tree is crossed through the house that joins it --, walks one closed-loop step at a time
// (re-planning on a bump), cuts a Cut tree in its way with the ROM's own script (YES), talks to a beat's person / reads its sign / steps on its
// tile, plays the ROM scene, fights a handed-off battle with pokemonTactics_play.mjs's player (healing first, as a player visits a Center), solves
// the Vermilion Gym's trash cans the way a player does (check cans until the first switch, then its neighbours), and fights a world-map chapter's
// stages from their nodes. A stuck step is REPORTED, never forced: no teleport, no state written but the HP a Center restores.
//
//   import { makeWalker } from './pokemonTactics_story_walk.mjs';
//   const K = makeWalker(G);  const d = K.cont(cleared);  const r = K.playStory(d, { last: 'saffron' });   // r.ok, r.log, r.chapters
import { tmod, J } from './pokemonTactics_lib.mjs';
import { makeDriver, ZONE, centerHeal } from './pokemonTactics_story_lib.mjs';
const P = await tmod('progress.js');
const { mapConnections } = await tmod('town.js');
const key = (m) => m.group + '.' + m.num;

export function makeWalker(G) {
  const R = G.regions[ZONE], M = R.storyMode, B = M.B, W = R.world, rom = R.kit.rom;
  /** CONTINUE of a v4 save of a run of k stages won (Charmander, Pikachu, Gyarados at L60) -> the driver; `rec`: record every action from the first
   *  press (d.rec, to be replayed on the page from the same save: saveOf(k)); `card: false` leaves the chapter card up */
  function saveOf(k) { return { v: 4, kind: 'tactics.campaign', run: { starter: 4, roster: [P.newMember(R.pack, 4, 60), P.newMember(R.pack, 25, 60), P.newMember(R.pack, 130, 60)], cleared: k, at: 'pallet', bag: {}, region: ZONE }, battle: null, at: 1 }; }
  function cont(k, seed = 7, { rec = false, card = true } = {}) {
    const d = makeDriver(G, seed); if (rec) d.rec = [];
    d.c = G.C.init({ seed, saved: P.decodeSave(R.pack, JSON.stringify(saveOf(k)), G.story.stages.length, G.saveWorld) });
    d.press('a'); if (card) d.card(); return d;
  }
  /** the cells of map g.n a walker reaches from (x, y): collision, water, ledges, elevation, and the map's objects that stand (visible by the story
   *  flags: `solid(obj)`); warp tiles are reached (entered) but not walked through. -> Set of 'x,y' */
  function staticReach(g, n, x, y, solid, tiles = null) {
    const m = W.map(g, n), K = (x, y) => y * m.width + x, water = M.ops.waterBehaviors || [];
    const occ = new Set(m.events.objects.filter(solid).map((o) => K(o.x, o.y)));
    const e0 = m.elevation[K(x, y)], z0 = e0 !== 0 && e0 !== 15 ? e0 : 0;
    const out = new Set([x + ',' + y]), seen = new Set([x + ',' + y + ',' + z0]), q = [[x, y, z0]];
    const isWarp = (x, y) => m.events.warps.some((w) => w.x === x && w.y === y);
    while (q.length) { const [cx, cy, z] = q.shift(); for (const [dir, [dx, dy]] of Object.entries(DXY)) { let nx = cx + dx, ny = cy + dy; if (!m.inside(nx, ny)) continue; const lg = M.ops.ledges[m.behavior[K(nx, ny)]]; if (lg) { if (lg !== dir) continue; nx += dx; ny += dy; if (!m.inside(nx, ny)) continue; } const i = K(nx, ny), e = m.elevation[i];
        const col = tiles && tiles[nx + ',' + ny] ? tiles[nx + ',' + ny].c : m.collision[i];
        if (isWarp(nx, ny) && !occ.has(i)) { out.add(nx + ',' + ny); if (col) continue; }
        if (col || water.includes(m.behavior[i]) || occ.has(i)) continue; if (z !== 0 && z !== 15 && e !== 0 && e !== 15 && e !== z) continue;
        const nz = e !== 0 && e !== 15 ? e : z, k = nx + ',' + ny + ',' + nz; if (seen.has(k)) continue; seen.add(k); out.add(nx + ',' + ny); q.push([nx, ny, nz]); } }
    return out;
  }
  /** walk to map `target` (and, with `near` = [x, y], to the part of it from which a cell beside (x, y) is reached), over the warps and connections
   *  of the chapter's area -- a graph of (map, reachable part) so a map split by a river or a cut tree is routed through the house that joins it */
  function goMap(d, target, log = [], near = null) {
    const bad = new Set();
    for (let hop = 0; hop < 60; hop++) {
      const o = d.c.ow; if (!o) return 'noow';
      const S = d.S(), area = o.area, inA = (g, n) => !area || area.some((a) => a[0] === g && a[1] === n);
      const cut = canCut(d);
      const solid = (ob) => !(ob.flag && S.flags[ob.flag]) && ob.gfx !== 92 /* item balls: picked */ && !(ob.gfx === 95 && cut) && (ob.gfx === 97 || ![2, 3, 4].includes(ob.movementType));
      const goal = (g, n, R) => g + '.' + n === target && (!near || [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 0]].some(([dx, dy]) => R.has((near[0] + dx) + ',' + (near[1] + dy))));
      const here = key(o.map), [g0, n0] = [o.map.group, o.map.num];
      const R0 = staticReach(g0, n0, o.player.x, o.player.y, solid, o.tiles);
      if (goal(g0, n0, R0)) return 'there';
      const sid = (g, n, R) => g + '.' + n + ':' + [...R].sort()[0] + ':' + R.size;
      const st0 = { g: g0, n: n0, R: R0, id: sid(g0, n0, R0) }, prev = new Map([[st0.id, null]]), q = [st0]; let found = null;
      while (q.length && !found) {
        const st = q.shift(), m = W.map(st.g, st.n), edges = [];
        m.events.warps.forEach((w, i) => { if (!st.R.has(w.x + ',' + w.y)) return; const g2 = w.destGroup, n2 = w.destNum; if (g2 === 127 || !inA(g2, n2)) return; const dw = W.map(g2, n2).events.warps[w.warpId]; if (!dw) return; edges.push({ g2, n2, x2: dw.x, y2: dw.y, how: 'warp', i }); });
        for (const c of mapConnections(rom, M.ops, st.g, st.n)) { if (!inA(c.group, c.num)) continue; const m2 = W.map(c.group, c.num), seenLand = new Set();
          for (const k of st.R) { const [x, y] = k.split(',').map(Number); if (!((c.dir === 'down' && y === m.height - 1) || (c.dir === 'up' && y === 0) || (c.dir === 'left' && x === 0) || (c.dir === 'right' && x === m.width - 1))) continue;
            const [lx, ly] = c.dir === 'down' ? [x - c.offset, 0] : c.dir === 'up' ? [x - c.offset, m2.height - 1] : c.dir === 'left' ? [m2.width - 1, y - c.offset] : [0, y - c.offset];
            if (!m2.inside(lx, ly) || m2.collision[ly * m2.width + lx]) continue; if (seenLand.has(lx + ',' + ly)) continue; seenLand.add(lx + ',' + ly);
            edges.push({ g2: c.group, n2: c.num, x2: lx, y2: ly, how: 'conn', dir: c.dir, off: c.offset }); } }
        for (const e of edges) { const R2 = staticReach(e.g2, e.n2, e.x2, e.y2, solid), id = sid(e.g2, e.n2, R2); if (prev.has(id) || bad.has(st.id + '>' + e.how + (e.i ?? e.dir) + '>' + id)) continue; const st2 = { g: e.g2, n: e.n2, R: R2, id }; prev.set(id, { st, e }); if (goal(e.g2, e.n2, R2)) { found = st2; break; } q.push(st2); }
      }
      if (!found) { if (process.env.TACTICS_WALK_TRACE) console.log('STATES', [...prev.keys()].map((k) => k.split(':')[0] + '@' + k.split(':')[1]).join(' ')); return 'nomappath'; }
      const hops = []; let t = found.id; while (prev.get(t)) { hops.unshift({ ...prev.get(t), to: t }); t = prev.get(t).st.id; }
      const h = hops[0], e = h.e; let r;
      const toR = (hops[0] && [...prev.entries()].length) ? null : null;
      if (e.how === 'warp') r = doorTo(d, e.i);
      else { const tgt = h.to; r = exitDir(d, e.dir, (x, y) => { const [lx, ly] = e.dir === 'down' ? [x - e.off, 0] : e.dir === 'up' ? [x - e.off, W.map(e.g2, e.n2).height - 1] : e.dir === 'left' ? [W.map(e.g2, e.n2).width - 1, y - e.off] : [0, y - e.off]; const m2 = W.map(e.g2, e.n2); if (!m2.inside(lx, ly) || m2.collision[ly * m2.width + lx]) return false; return sid(e.g2, e.n2, staticReach(e.g2, e.n2, lx, ly, solid)) === tgt; }); }
      log.push(here + ' ' + e.how + (e.i ?? e.dir) + ' -> ' + r + ' @' + d.where());
      if (d.c.scene === 'deploy') { const f = fight(d); log.push('fight ' + f); continue; }
      if (r === 'map' && key(d.c.ow.map) !== here) continue;
      if (r === 'script' || r === 'scene') { const s = d.scene(); log.push('scene ' + s); if (d.c.scene === 'deploy') log.push('fight ' + fight(d)); continue; }
      bad.add(st0.id + '>' + e.how + (e.i ?? e.dir) + '>' + h.to);
    }
    return 'hops';
  }
  const DXY = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  /** a Cut tree is in the way only until the player holds HM01 (item tmItem0 + 50, ROM order): then the walker cuts it with the ROM's script */
  const canCut = (d) => !!(d.S() && d.S().items && d.S().items[M.ops.tmItem0 + 50] > 0);
  /** BFS as town.js moves: collision (script tiles), water, elevation (z), ledges, objects; `fail` = learned blocked moves 'x,y,dir' */
  function myPath(d, tx, ty, fail = new Set()) {
    const o = d.c.ow, m = W.map(o.map.group, o.map.num), K = (x, y) => y * m.width + x;
    const isTree = (q) => (W.map(o.map.group, o.map.num).events.objects.find((e) => e.localId === q.id) || {}).gfx === 95;
    const cut = canCut(d);
    const occ = new Set(o.objs.filter((q) => q.vis && !q.hidden && !(cut && isTree(q))).map((q) => K(q.x, q.y)));
    const water = M.ops.waterBehaviors || [];
    const blocked = (x, y, z) => { const i = K(x, y), t = o.tiles && o.tiles[x + ',' + y]; if (t ? t.c : m.collision[i]) return true; if (water.includes(m.behavior[i])) return true; const e = m.elevation[i]; if (z !== 0 && z !== 15 && e !== 0 && e !== 15 && e !== z) return true; return occ.has(i); };
    const zAfter = (x, y, z) => { const e = m.elevation[K(x, y)]; return e !== 0 && e !== 15 ? e : z; };
    const s0 = o.player.x + ',' + o.player.y + ',' + o.player.z;
    const prev = new Map([[s0, null]]), q = [[o.player.x, o.player.y, o.player.z]]; let goal = null;
    while (q.length) {
      const [x, y, z] = q.shift(); if (x === tx && y === ty) { goal = x + ',' + y + ',' + z; break; }
      for (const [dir, [dx, dy]] of Object.entries(DXY)) {
        if (fail.has(x + ',' + y + ',' + dir)) continue;
        let nx = x + dx, ny = y + dy; if (!m.inside(nx, ny)) continue;
        const ledge = M.ops.ledges[m.behavior[K(nx, ny)]];
        if (ledge) { if (ledge !== dir) continue; nx += dx; ny += dy; if (!m.inside(nx, ny) || blocked(nx, ny, z)) continue; }
        else if (blocked(nx, ny, z) && !(nx === tx && ny === ty)) continue;
        const nz = zAfter(nx, ny, z), k = nx + ',' + ny + ',' + nz; if (prev.has(k)) continue;
        prev.set(k, [x + ',' + y + ',' + z, dir]); q.push([nx, ny, nz]);
      }
    }
    if (!goal) return null;
    const out = []; let k = goal; while (prev.get(k)) { const [pk, dir] = prev.get(k); out.unshift(dir); k = pk; }
    return out;
  }
  /** closed-loop walk: one step at a time, re-planning; -> 'there' | 'script' | 'map' | 'scene' | 'nopath' */
  function goto(d, tx, ty) {
    const fail = new Set(); d.idle();
    const m0 = key(d.c.ow.map);
    for (let n = 0; n < 600; n++) {
      if (d.c.scene !== 'ow') return 'scene';
      const o = d.c.ow; if (key(o.map) !== m0) return 'map';
      if (o.player.x === tx && o.player.y === ty) return 'there';
      const p = myPath(d, tx, ty, fail); if (process.env.TACTICS_WALK_TRACE) console.log('goto', o.player.x, o.player.y, '->', tx, ty, JSON.stringify(p && p.slice(0, 3)), [...fail].join(' ')); if (!p || !p.length) return 'nopath';
      const x0 = o.player.x, y0 = o.player.y, dir = p[0];
      { const [dx, dy] = DXY[dir], tree = o.objs.find((q) => q.vis && !q.hidden && q.x === x0 + dx && q.y === y0 + dy && canCut(d) && (W.map(o.map.group, o.map.num).events.objects.find((e) => e.localId === q.id) || {}).gfx === 95);
        if (tree) { d.face(dir); d.press('a'); d.scene(); const tv = () => { const q = d.c.ow && d.c.ow.objs.find((k) => k.id === tree.id); return !!q && q.vis && !q.gone; }; for (let i = 0; i < 120 && d.c.scene === 'ow' && tv(); i++) d.tick(); if (d.c.scene !== 'ow') return 'scene'; if (tv()) { fail.add(x0 + ',' + y0 + ',' + dir); } continue; } }
      if (o.player.dir !== dir) { d.press(dir); d.idle(40); }
      for (let i = 0; i < 40 && d.c.scene === 'ow' && d.c.ow.player.walk; i++) d.tick();
      if (d.c.scene === 'ow' && d.c.ow.player.x === x0 && d.c.ow.player.y === y0 && key(d.c.ow.map) === m0 && !d.running()) { d.press(dir); d.idle(40); for (let i = 0; i < 40 && d.c.scene === 'ow' && d.c.ow.player.walk; i++) d.tick(); }
      if (d.c.scene !== 'ow') return 'scene';
      if (d.running()) return 'script';
      if (key(d.c.ow.map) !== m0) { d.idle(); return 'map'; }
      if (d.c.ow.player.x === x0 && d.c.ow.player.y === y0) fail.add(x0 + ',' + y0 + ',' + dir);
    }
    return 'nopath';
  }
  function walkTo(d, x, y) { for (let t = 0; t < 8; t++) { const r = goto(d, x, y); if (r !== 'script') return r; const s = d.scene(); if (s !== 'idle') return 'scene'; } return 'script'; }
  function exitDir(d, dir, okLand = null) {
    d.idle(); const o = d.c.ow, m = W.map(o.map.group, o.map.num), cand = [], m0 = key(o.map);
    for (let i = 0; i < (dir === 'up' || dir === 'down' ? m.width : m.height); i++) {
      const x = dir === 'left' ? 0 : dir === 'right' ? m.width - 1 : i, y = dir === 'up' ? 0 : dir === 'down' ? m.height - 1 : i;
      if (m.collision[y * m.width + x]) continue; if (okLand && !okLand(x, y)) continue; const p = myPath(d, x, y); if (p) cand.push([p.length, x, y]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, x, y] of cand.slice(0, 8)) {
      const r = walkTo(d, x, y); if (r === 'map') return r; if (r === 'scene') return r; if (r !== 'there') continue;
      d.step(dir); if (d.c.scene !== 'ow') return 'scene'; if (key(d.c.ow.map) !== m0) return 'map'; if (d.running()) return 'script';
    }
    return 'noexit';
  }
  function doorTo(d, i) {
    const o = d.c.ow, w = W.map(o.map.group, o.map.num).events.warps[i], m0 = key(o.map); if (!w) return 'nowarp';
    const r = walkTo(d, w.x, w.y); if (r === 'map' || r === 'scene') return r; if (r !== 'there') return r;
    for (const dir of ['down', 'up', 'left', 'right']) { d.step(dir); if (d.c.scene !== 'ow') return 'scene'; if (key(d.c.ow.map) !== m0) return 'map'; if (d.c.ow.player.x !== w.x || d.c.ow.player.y !== w.y) { const r2 = walkTo(d, w.x, w.y); if (r2 === 'map') return r2; } }
    return 'stuck';
  }
  function talkTo(d, id) {
    d.idle();
    const o = d.c.ow.objs.find((q) => q.id === id); if (!o) return 'noobject';
    const c = [];
    for (const [dir, [dx, dy]] of [['up', [0, 1]], ['down', [0, -1]], ['left', [1, 0]], ['right', [-1, 0]]]) { const p = myPath(d, o.x + dx, o.y + dy); if (p) c.push([p.length, dir, o.x + dx, o.y + dy]); }
    c.sort((a, b) => a[0] - b[0]);
    for (const [, dir, x, y] of c) {
      const r = walkTo(d, x, y); if (r === 'scene' || r === 'map') return r; if (r !== 'there') continue;
      if (d.c.ow.player.x !== x || d.c.ow.player.y !== y) continue;
      d.face(dir); d.press('a'); return d.scene();
    }
    return 'nopath';
  }
  function trigger(d, b) {
    d.idle();
    const t = b.trigger, o = d.c.ow, m = W.map(o.map.group, o.map.num);
    if ('object' in t) return talkTo(d, t.object);
    if ('coord' in t) { const ce = m.events.coords[t.coord]; const r = walkTo(d, ce.x, ce.y); if (r === 'there' && !d.running()) return 'there-noscript'; return d.c.scene === 'ow' ? d.scene() : d.c.scene; }
    if ('bg' in t) { const bg = m.events.bgs[t.bg]; for (const [dir, [dx, dy]] of [['up', [0, 1]], ['down', [0, -1]], ['left', [1, 0]], ['right', [-1, 0]]]) { if (!myPath(d, bg.x + dx, bg.y + dy)) continue; const r = walkTo(d, bg.x + dx, bg.y + dy); if (r !== 'there') return r; d.face(dir); d.press('a'); return d.scene(); } return 'nopath'; }
    if ('mapScript' in t) { d.idle(); return d.c.scene === 'ow' ? d.scene() : d.c.scene; }
    return 'trigger?';
  }
  function fight(d) { if (d.c.scene === 'deploy') for (const m of d.c.run.roster) centerHeal(G, ZONE, m);   // (merge) + PP and status ([t5] 'carry')
 /* the player visits a Center between battles (RULES.md: HP is kept between battles; a Center restores it) */ let f = d.fight(); for (let i = 0; i < 300 && ['story', 'gain', 'loot', 'recruit', 'bond', 'promote', 'learn'].includes(d.c.scene); i++) d.press('a'); if (f.startsWith('stuck')) f = ['ow', 'card', 'world'].includes(d.c.scene) ? 'won' : 'stuck:' + d.c.scene; return f; }
  function settleScene(d, log) {
    for (let i = 0; i < 12; i++) {
      if (d.c.scene === 'deploy') { log.push('fight ' + fight(d)); continue; }
      if (d.c.scene === 'card') { d.card(); continue; }
      if (d.c.scene === 'ow' && (d.running() || d.c.ow.pending)) { d.scene(); continue; }
      break;
    }
  }
  /** Vermilion Gym's trash cans, solved as a player does: check cans until the first switch (temp flag 0x1), then its neighbours; a wrong one resets */
  function solveCans(d, log) {
    const m = W.map(9, 6), cans = m.events.bgs.map((b, i) => ({ ...b, i })).filter((b) => b.y >= 10 && b.y <= 14);
    const num = (b) => ((b.y - 10) / 2) * 5 + (b.x - 1) / 2 + 1, byNum = new Map(cans.map((b) => [num(b), b]));
    const look = (b) => trigger(d, { trigger: { bg: b.i } });
    let tries = 0;
    for (let round = 0; round < 12 && !d.S().flags[0x264]; round++) {
      let first = null;
      for (const b of cans) { look(b); tries++; if (d.S().flags[0x1]) { first = num(b); break; } }
      if (!first) continue;
      const col = (first - 1) % 5, row = ((first - 1) / 5) | 0, nb = [];
      if (col > 0) nb.push(first - 1); if (col < 4) nb.push(first + 1); if (row > 0) nb.push(first - 5); if (row < 2) nb.push(first + 5);
      for (const j of nb) { if (!d.S().flags[0x1]) look(byNum.get(first)); look(byNum.get(j)); tries++; if (d.S().flags[0x264]) break; }
    }
    log.push('  trash cans: ' + (d.S().flags[0x264] ? 'solved' : 'NOT solved') + ' in ' + tries + ' looks');
    return !!d.S().flags[0x264];
  }
  /** `first`: stop as the chapter's first beat to play is set off (its scene / its battle's deploy screen open) */
  function playWalk(d, ch, log, { first = false, before = null } = {}) {
    for (const b of ch.beats) {
      if (B.done(ch, d.S())) break;
      if (b.optional) continue;
      const gateObj = 'object' in b.trigger && [95, 97].includes((W.map(b.map.group, b.map.num).events.objects.find((q) => q.localId === b.trigger.object) || {}).gfx);   // a Cut tree / boulder: cut again on every visit
      if (d.S().seen.includes(b.id) && !b.stage && !gateObj) continue;
      if (b.stage && d.c.run.cleared > R.story.stages.findIndex((s) => s.id === b.stage)) continue;
      if (d.c.scene !== 'ow') { log.push('  ! not in ow before ' + b.id + ': ' + d.c.scene); return false; }
      const near = (() => { const m = W.map(b.map.group, b.map.num), t = b.trigger; if ('object' in t) { const ob = m.events.objects.find((q) => q.localId === t.object); return ob ? [ob.x, ob.y] : null; } if ('coord' in t) { const c = m.events.coords[t.coord]; return [c.x, c.y]; } if ('bg' in t) { const c = m.events.bgs[t.bg]; return [c.x, c.y]; } return null; })();
      let g = goMap(d, b.map.group + '.' + b.map.num, log, near);
      if (B.done(ch, d.S())) break;
      if (g !== 'there' && key(d.c.ow.map) === '9.6' && solveCans(d, log)) g = goMap(d, b.map.group + '.' + b.map.num, log, near);
      if (g !== 'there') { log.push('  ! ' + b.id + ' goMap ' + g + ' @' + d.where()); return false; }
      settleScene(d, log);
      if (d.S().seen.includes(b.id) && !b.stage && !gateObj) { log.push('  ' + b.id + ' (on arrival)'); continue; }
      if (before) before(b);   // (the phone journey arms its stop at the beat's first ROM line here)
      const r = trigger(d, b);
      log.push('  ' + b.id + ' trigger -> ' + r + ' scene ' + d.c.scene + ' @' + d.where());
      if (first) return b.id;
      settleScene(d, log);
      for (const t of b.chain || []) { const r2 = trigger(d, { ...b, trigger: t }); log.push('    chain ' + JSON.stringify(t) + ' -> ' + r2 + ' @' + d.where()); settleScene(d, log); }
      const ok = b.stage ? d.c.run.cleared > R.story.stages.findIndex((s) => s.id === b.stage) : d.S().seen.includes(b.id);
      if (!ok) { log.push('  ! beat ' + b.id + ' not done; scene ' + d.c.scene + ' note ' + J(d.c.owNote)); return false; }
      if (d.c.scene !== 'ow') break;   // the chapter ended (world / card)
    }
    return true;
  }
  function playWorld(d, ch, log, { first = false } = {}) {
    for (const sid of ch.stages || []) {
      const si = R.story.stages.findIndex((s) => s.id === sid);
      if (d.c.run.cleared > si) continue;
      if (d.c.scene !== 'world') { log.push('  ! not on world for ' + sid + ': ' + d.c.scene); return false; }
      const nodes = d.view().nodes, ni = nodes.findIndex((n, k) => G.C.menuRows(d.c, k).some((r) => r.id === 'stage' && r.stage === si));
      const row = ni < 0 ? null : d.node(nodes[ni].id, (r) => r.id === 'stage' && r.stage === si);
      if (!row && process.env.TACTICS_WALK_TRACE) console.log('NOROW', sid, si, 'ni', ni, 'scene', d.c.scene, 'wsel', d.c.wsel, 'wmenu', J(d.c.wmenu), 'nodes', nodes.length, nodes.map((n, k) => n.id + ':' + G.C.menuRows(d.c, k).filter((r) => r.id === 'stage').map((r) => r.stage).join('/')).filter((x) => /\d/.test(x)).join(' '));
      if (!row) { log.push('  ! no row for ' + sid + ' at ' + ch.node + ' rows ' + J(G.C.menuRows(d.c, d.view().nodes.findIndex((n) => n.id === ch.node)).map(r=>r.id+':'+(r.stage??r.chapter)))); return false; }
      if (first) return sid;
      const f = fight(d); log.push('  ' + sid + ' ' + f + ' -> ' + d.c.scene);
      settleScene(d, log);
      for (let i = 0; i < 50 && d.c.scene !== 'world' && d.c.scene !== 'ow'; i++) d.press('a');
    }
    return true;
  }

  /** play the story on from the chapter being played to the end (or past chapter `last`), every chapter as a player does: an overworld chapter walked
   *  beat by beat (its ROM scripts, its battles handed off and fought), a world-map chapter's stages fought from their nodes -> { ok, log, chapters } */
  function playStory(d, { last = null, log = [] } = {}) {
    const chapters = [];
    for (let n = 0; n < 60; n++) {
      const a = B.active(d.S()); if (!a) { log.push('STORY DONE'); return { ok: true, log, chapters }; }
      log.push('== ' + a.id + ' scene ' + d.c.scene + ' @' + d.where() + ' cleared ' + d.c.run.cleared);
      if (d.c.scene === 'card') d.card();
      if (a.walk && d.c.scene === 'world') { const row = d.node(a.node, (r) => r.id === 'story'); d.card(); log.push('  entered via STORY: ' + !!row + ' @' + d.where()); }
      const ok = a.walk ? playWalk(d, a, log) : playWorld(d, a, log);
      for (let i = 0; i < 400 && d.c.scene === 'ow' && B.active(d.S()) === a && !B.done(a, d.S()); i++) d.tick();
      if (d.c.scene === 'card') d.card();
      if (!ok || B.active(d.S()) === a) { log.push('STUCK in ' + a.id + ' until ' + J(a.until) + ' holds=' + B.done(a, d.S())); return { ok: false, log, chapters }; }
      chapters.push(a.id);
      if (last && a.id === last) return { ok: true, log, chapters };
    }
    return { ok: false, log, chapters };
  }
  return { saveOf, cont, staticReach, goMap, myPath, goto, walkTo, exitDir, doorTo, talkTo, trigger, fight, settleScene, solveCans, playWalk, playWorld, playStory };
}
