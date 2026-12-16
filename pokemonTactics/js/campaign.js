// pokemonTactics/js/campaign.js -- THE SINGLE-PLAYER CAMPAIGN (story v1) AROUND THE STAGE GAME: title -> choose the starter -> the story map (stage
// select) -> deploy -> the stage (model.js, unchanged rules) -> the trainers' ROM defeat lines -> EXP / level-ups / evolutions -> recruit one -> save.
//
//   const C = createCampaign(host);
//   let c = C.init({ seed, saved, quick });          // saved: progress.js decodeSave(...) or null; quick: the quick battle's suspend save or null
//   ({ model: c, effects } = C.press(c, 'a'));       // the same actions as model.js; C.pointer(c, { kind, x, y }); C.tick(c)
//   C.view(c)                                         // what campaign_screen.js draws (JSON); a stage's own view is in view.inner
//   C.saveRecord(c)                                   // what boot.js stores now: { key: 'campaign' | 'quick', record } or null
//   C.stage(c)                                        // the live stage game + its model ({ game, model }) or null
//
// host = {
//   story,                                  // story.js loadStory
//   pack,                                   // the ROM pack (names, EXP tables, learnsets, evolutions)
//   quick,                                  // game.js buildGame(...) of the one-stage quick battle (stage.manifest.json)
//   stageGame(index, starter, members),     // game.js buildCampaignStage for that stage, those deployed members (deterministic: the same arguments give
//                                           //   the same stage, so a saved battle replays exactly)
//   measure(font, s), msgPx,                // ROM font widths (message wrapping)
//   msg(key, roles)                         // battle_text.js compose (the ROM's result lines)
// }
//
// PURE as model.js is: no DOM, no clock, no storage, no randomness of its own (a stage's seed is derived from the run's seed with model.js nextSeed).

import { word } from './words.js';
import { nextSeed } from './model.js';
import { newMember, gainExp, expGain, recruitOptions, MAX_ROSTER } from './progress.js';
import { bagAdd, bagList, equip, unequip } from './bag.js';
import { wildHeld, dropDraw } from './drops.js';

/* (items track) THE STAGE-CLEAR REWARD, a site rule (RULES.md "Items"): every foe knocked out also yields its species' ROM wild held item at the ROM's
 * wild rates (common 50 %, rare 5 %: drops.js wildHeld), drawn from the battle seed's own draw (SPOILS_SALT keeps it apart from a wild unit's roll). */
export const SPOILS_SALT = 0x5f0115;

export const CAMPAIGN_VERSION = 1;
export const CGEOM = Object.freeze({
  titleMenu: Object.freeze({ x: 76, y: 70, w: 88, pitch: 16 }),
  starter: Object.freeze({ y: 36, w: 60, h: 70, xs: Object.freeze([14, 90, 166]) }),
  yesNo: Object.freeze({ x: 180, y: 118, w: 44, pitch: 16 }),
  hub: Object.freeze({ x: 10, y: 34, w: 148, pitch: 16 }),
  grid: Object.freeze({ x: 4, y: 28, w: 114, h: 20, pitch: 21, cols: 2, rows: 6 }),
  chip: Object.freeze({ x: 172, y: 6, w: 62, h: 18 }),
  bagList: Object.freeze({ x: 8, y: 28, w: 152, h: 78, pitch: 13, rows: 6 }),         // (items track) the BAG screen's list, its detail window
  bagSide: Object.freeze({ x: 172, y: 28, w: 60, h: 78 }),
});
const clone = (v) => JSON.parse(JSON.stringify(v));

export function createCampaign(host) {
  const { story, pack } = host;
  const N = story.stages.length, DEPLOY = story.deploy || 4;
  const memo = new Map();
  function stageGameOf(b, starter) {
    const key = b.stage + '|' + starter + '|' + JSON.stringify(b.roster) + '|' + JSON.stringify(b.bag || null);
    let g = memo.get(key);
    if (!g) { g = host.stageGame(b.stage, starter, b.roster, b.bag || {}); memo.set(key, g); if (memo.size > 3) memo.delete(memo.keys().next().value); }
    return g;
  }
  const name = (sp) => pack.species[sp].name;

  /* ---- messages (model.js's wrapping, the same box) ---- */
  function wrapLine(s) {
    const max = host.msgPx || 216, out = [];
    let line = '';
    for (const wd of s.split(' ')) { const t = line ? line + ' ' + wd : wd; if (!line || host.measure('normal', t) <= max) line = t; else { out.push(line); line = wd; } }
    if (line) out.push(line);
    return out;
  }
  function pagesOf(text) {
    const pages = [];
    for (const page of String(text).split('\\p')) {
      const lines = [];
      for (const ln of page.split('\n')) if (ln.trim()) lines.push(...wrapLine(ln.trim()));
      for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2));
    }
    return pages;
  }

  /* ---- init ---- */
  function titleRows(c) {
    const rows = [];
    if (c.saved || c.quickSave) rows.push({ id: 'continue', label: word('continue') });
    rows.push({ id: 'new', label: word('newGame') }, { id: 'quick', label: word('quick') }, { id: 'controls', label: word('controls') });
    return rows;
  }
  function init({ seed = 1, saved = null, quick = null } = {}) {
    return { v: CAMPAIGN_VERSION, scene: 'title', tick: 0, seed: seed >>> 0, cur: 0, saved: saved ? clone(saved) : null, quickSave: quick ? clone(quick) : null,
      run: null, sel: 0, deploy: [], battle: null, inner: null, pages: null, gain: null, recruit: null, confirm: null, lost: null, games: 0, bagUi: null, loot: null };
  }

  /* ---- the stage ---- */
  function startBattle(c, stageIdx, deploy, seed) {
    const roster = deploy.map((i) => clone(c.run.roster[i]));
    c.battle = { stage: stageIdx, deploy: deploy.slice(), roster, seed: seed >>> 0, bag: clone(c.run.bag || {}) };
    c.inner = stageGameOf(c.battle, c.run.starter).tactics.begin(c.battle.seed);
    c.scene = 'battle'; c.lost = null;
  }
  /** A saved battle: the same stage, the same deployed members as they were when it began, the same seed, every command replayed. */
  function resumeBattle(c, b) {
    c.battle = { stage: b.stage, deploy: b.deploy.slice(), roster: clone(b.roster), seed: b.seed >>> 0, bag: clone(b.bag || {}) };
    c.inner = stageGameOf(c.battle, c.run.starter).tactics.begin(c.battle.seed, { seed: c.battle.seed, commands: b.commands });
    c.scene = 'battle'; c.lost = null;
  }
  function stageSeed(c) { c.seed = nextSeed(c.seed); return c.seed; }
  /** The stage is won: EXP for each knock-out (to the unit that dealt it), level-ups and evolutions, the defeat lines, the recruits. */
  function cleared(c) {
    const b = c.battle, g = stageGameOf(b, c.run.starter);
    const rp = g.replay(b.seed, g.tactics.commands(c.inner)), ev = rp.events;
    const exp = b.roster.map(() => 0);
    let lastHit = null;
    for (const e of ev) {
      if (e.t === 'hit') lastHit = e;
      if (e.t === 'faint' && lastHit && lastHit.target === e.unit && e.unit[0] === 'F' && lastHit.unit[0] === 'P') {
        const foe = g.units.find((u) => u.id === e.unit), k = Number(lastHit.unit.slice(1));
        if (foe && k >= 0 && k < exp.length) exp[k] += expGain(pack, foe.species, foe.level);
      }
    }
    const rows = [];
    b.deploy.forEach((ri, k) => {
      const before = c.run.roster[ri];
      const r = gainExp(pack, before, exp[k]);
      c.run.roster[ri] = r.member;
      rows.push({ species: r.member.species, from: before.species, level: r.member.level, exp: exp[k], up: r.levels.length > 0, evolved: r.evolved.length > 0, learned: r.learned });
    });
    c.gain = { rows };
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
    const trainers = g.trainers;
    const opts = c.run.roster.length < MAX_ROSTER ? recruitOptions(trainers) : [];
    c.recruit = opts.length ? { options: opts, cursor: 0 } : null;
    const defeat = trainers.map((t) => t.defeat).filter(Boolean).join('\\p');
    c.pages = { lines: pagesOf(defeat), i: 0, then: 'gain' };
    if (!c.pages.lines.length) { c.pages = null; c.scene = 'gain'; } else c.scene = 'story';
    c.run.cleared = Math.max(c.run.cleared, b.stage + 1);
    c.cur = 0;
  }
  function finishStage(c) {
    c.battle = null; c.inner = null; c.gain = null; c.recruit = null; c.pages = null; c.loot = null;
    c.scene = 'hub'; c.sel = Math.min(c.run.cleared, N - 1); c.cur = c.sel;
  }
  function toHub(c) { c.scene = 'hub'; c.sel = Math.min(c.run.cleared, N - 1); c.cur = c.sel; }
  function toDeploy(c, stageIdx) {
    c.sel = stageIdx; c.scene = 'deploy';
    c.deploy = c.run.roster.map((_, i) => i).slice(0, Math.min(DEPLOY, c.run.roster.length));
    c.cur = 0;
  }
  function beginSelected(c) {
    const intro = story.stages[c.sel];
    startBattle(c, c.sel, c.deploy, stageSeed(c));
    c.games++;
    return intro;
  }

  /* ---- (items track) the BAG: the run's items (ROM icons, names, descriptions) and EQUIP / TAKE onto the roster (Fire Emblem's preparations) ---- */
  const kit = host.items;
  function bagRows(c) { return bagList(c.run.bag || {}, kit); }
  function openBag(c) { if (!c.run.bag) c.run.bag = {}; c.scene = 'bag'; c.bagUi = { cur: 0, top: 0, mode: 'list', pick: 0, mcur: 0, note: null }; }
  function bagPress(c, action, fx, out) {
    const B = c.bagUi, rows = bagRows(c), n = rows.length, total = n + 1;              // the last cell is TAKE (a held item back into the bag)
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
    B.note = null;
    if (B.mode === 'list') {
      if (ud) { B.cur = Math.max(0, Math.min(total - 1, B.cur + ud)); }
      else if (lr) { B.cur = lr > 0 ? n : Math.min(B.cur, Math.max(0, n - 1)); }
      else if (action === 'b') { c.bagUi = null; toHub(c); return out(); }
      else if (action === 'a') {
        if (B.cur === n) { B.mode = 'member'; B.pick = 0; B.mcur = 0; }
        else if (rows[B.cur] && kit.info(rows[B.cur].id).hold) { B.mode = 'member'; B.pick = rows[B.cur].id; B.mcur = 0; }
        else B.note = 'noEffect';
      }
      B.cur = Math.max(0, Math.min(total - 1, B.cur));
      const L = CGEOM.bagList;
      if (B.cur < n) { if (B.cur < B.top) B.top = B.cur; if (B.cur >= B.top + L.rows) B.top = B.cur - L.rows + 1; }
      return out();
    }
    const G = CGEOM.grid, m = c.run.roster.length;
    if (ud) { B.mcur = Math.max(0, Math.min(m - 1, B.mcur + ud * G.cols)); return out(); }
    if (lr) { B.mcur = Math.max(0, Math.min(m - 1, B.mcur + lr)); return out(); }
    if (action === 'b') { B.mode = 'list'; return out(); }
    if (action === 'a') {
      const r = B.pick ? equip(c.run, B.mcur, B.pick, kit) : unequip(c.run, B.mcur);
      if (r.ok) { c.run = r.run; fx.push({ type: B.pick ? 'equip' : 'unequip', member: B.mcur, item: B.pick || 0 }); B.mode = 'list'; const k = bagRows(c).length; B.cur = Math.min(B.cur, k); B.top = Math.max(0, Math.min(B.top, k - 1)); }
      else B.note = r.why === 'nothing-held' ? 'noneHeld' : 'noEffect';
    }
    return out();
  }
  function bagView(c, v) {
    const B = c.bagUi, rows = bagRows(c), L = CGEOM.bagList;
    v.header = B.mode === 'member' ? (B.pick ? kit.info(B.pick).name : word('take')) : word('bag');
    if (B.mode === 'list') {
      v.list = { ...L, top: B.top, cursor: B.cur, rows: rows.slice(B.top, B.top + L.rows).map((r) => { const inf = kit.info(r.id); return { id: r.id, name: inf.name, count: word('times', { n: r.count }), grey: !inf.hold && !inf.heal }; }) };
      v.chip = { label: word('take'), ...CGEOM.chip, on: B.cur === rows.length };
      const cur = rows[B.cur];
      v.side = { ...CGEOM.bagSide, item: cur ? cur.id : 0, grey: !!cur && !kit.info(cur.id).hold && !kit.info(cur.id).heal, tag: cur ? (kit.info(cur.id).hold ? word('hold') : kit.info(cur.id).heal ? word('item') : word('noEffect')) : '' };
      v.msg = cur ? descLines(kit.info(cur.id).desc) : [word('takeHint')];
      v.hits = v.list.rows.map((_, i) => ({ i: B.top + i, x: L.x, y: L.y + i * L.pitch, w: L.w, h: L.pitch })).concat([{ i: rows.length, ...CGEOM.chip }]);
    } else {
      v.cells = c.run.roster.map((mb) => ({ species: mb.species, name: name(mb.species), level: mb.level, exp: mb.held ? kit.info(mb.held).name : word('none'), held: mb.held | 0 }));
      v.grid = CGEOM.grid; v.cursor = B.mcur;
      v.hits = gridHits(v.cells.length, false);
    }
    if (B.note) v.msg = [word(B.note)];
    return v;
  }
  function descLines(text) { return pagesOf(String(text || '').replace(/\n/g, ' '))[0] || []; }

  /* ---- input ---- */
  function deployCount(c) { return c.run ? c.run.roster.length : 0; }
  function press(c0, action) {
    const c = clone(c0), fx = [];
    const out = () => ({ model: c, effects: fx });
    const ud = action === 'up' ? -1 : action === 'down' ? 1 : 0, lr = action === 'left' ? -1 : action === 'right' ? 1 : 0;
    switch (c.scene) {
      case 'title': {
        const rows = titleRows(c);
        if (ud) { c.cur = (c.cur + rows.length + ud) % rows.length; return out(); }
        if (action !== 'a' && action !== 'start') return out();
        const id = rows[c.cur].id;
        if (id === 'controls') { fx.push({ type: 'controls' }); return out(); }
        if (id === 'new') { c.scene = 'starter'; c.cur = 1; c.confirm = null; c.run = null; return out(); }
        if (id === 'quick') { c.scene = 'quick'; c.inner = host.quick.tactics.begin(c.games ? nextSeed(c.seed) : c.seed); if (c.games) c.seed = nextSeed(c.seed); c.games++; fx.push({ type: 'start', seed: c.inner.seed, mode: 'quick' }); return out(); }
        if (id === 'continue') {
          const useQuick = c.quickSave && (!c.saved || (c.quickSave.at || 0) > (c.saved.at || 0));
          if (useQuick) {
            try { c.inner = host.quick.tactics.begin(c.quickSave.seed, c.quickSave); c.scene = 'quick'; c.seed = c.quickSave.seed >>> 0; c.quickSave = null; c.games++; fx.push({ type: 'continue', mode: 'quick' }); }
            catch (_e) { c.quickSave = null; c.cur = 0; c.scene = 'title'; c.inner = null; fx.push({ type: 'badSave', mode: 'quick' }); }
            return out();
          }
          try {
            c.run = clone(c.saved.run);
            if (c.saved.battle) { const b = c.saved.battle; resumeBattle(c, b); c.seed = b.seed; }
            else toHub(c);
            c.games++; fx.push({ type: 'continue', mode: 'campaign' });
          } catch (_e) { c.saved = null; c.run = null; c.battle = null; c.inner = null; c.scene = 'title'; c.cur = 0; fx.push({ type: 'badSave', mode: 'campaign' }); }
          return out();
        }
        return out();
      }
      case 'starter': {
        if (c.confirm) {
          if (ud) { c.confirm.cur = 1 - c.confirm.cur; return out(); }
          if (action === 'b' || (action === 'a' && c.confirm.cur === 1)) { c.confirm = null; return out(); }
          if (action === 'a') {
            const st = story.starters[c.cur];
            c.run = { starter: st.species, roster: [newMember(pack, st.species, st.level)], cleared: 0, bag: {} };
            c.saved = null; c.confirm = null; toHub(c); fx.push({ type: 'newRun', starter: st.species });
          }
          return out();
        }
        if (lr) { c.cur = (c.cur + 3 + lr) % 3; return out(); }
        if (action === 'a') { c.confirm = { cur: 0 }; return out(); }
        if (action === 'b') { c.scene = 'title'; c.cur = 0; return out(); }
        return out();
      }
      case 'hub': {
        const last = Math.min(c.run.cleared, N - 1);
        if (ud) { c.cur = Math.max(0, Math.min(last, c.cur + ud)); return out(); }
        if (action === 'a') { toDeploy(c, c.cur); return out(); }
        if (action === 'x' || action === 'select' || action === 'r') { openBag(c); return out(); }          // (items track) the BAG
        if (action === 'b') { c.scene = 'title'; c.cur = 0; c.saved = { run: clone(c.run), battle: null, at: 0 }; return out(); }
        return out();
      }
      case 'deploy': {
        const n = deployCount(c), G = CGEOM.grid, total = n + 1;           // the last cell is BEGIN
        if (ud) { c.cur = Math.max(0, Math.min(total - 1, c.cur + ud * G.cols)); if (c.cur >= total) c.cur = total - 1; return out(); }
        if (lr) { c.cur = Math.max(0, Math.min(total - 1, c.cur + lr)); return out(); }
        if (action === 'b') { toHub(c); c.cur = c.sel; return out(); }
        if (action === 'start') { beginSelected(c); fx.push({ type: 'start', mode: 'campaign', stage: c.battle.stage }); return out(); }
        if (action === 'a') {
          if (c.cur === n) { beginSelected(c); fx.push({ type: 'start', mode: 'campaign', stage: c.battle.stage }); return out(); }
          const at = c.deploy.indexOf(c.cur);
          if (at >= 0) { if (c.deploy.length > 1) c.deploy.splice(at, 1); }
          else if (c.deploy.length < DEPLOY) { c.deploy.push(c.cur); c.deploy.sort((a, b) => a - b); }
          return out();
        }
        return out();
      }
      case 'story': {
        if (action === 'a' || action === 'b' || action === 'start') { c.pages.i++; if (c.pages.i >= c.pages.lines.length) { c.scene = c.pages.then; c.pages = null; } }
        return out();
      }
      case 'gain': {
        if (action === 'a' || action === 'b' || action === 'start') {
          if (c.loot) c.scene = 'loot';
          else if (c.recruit) { c.scene = 'recruit'; c.recruit.cursor = 0; } else { finishStage(c); fx.push({ type: 'stageClear' }); }
        }
        return out();
      }
      case 'loot': {                                                    // (items track) what the stage gave: drops and spoils, into the bag
        if (action === 'a' || action === 'b' || action === 'start') { c.loot = null; if (c.recruit) { c.scene = 'recruit'; c.recruit.cursor = 0; } else { finishStage(c); fx.push({ type: 'stageClear' }); } }
        return out();
      }
      case 'bag': return bagPress(c, action, fx, out);
      case 'recruit': {
        const n = c.recruit.options.length, total = n + 1, G = CGEOM.grid;     // the last cell is SKIP
        if (ud) { c.recruit.cursor = Math.max(0, Math.min(total - 1, c.recruit.cursor + ud * G.cols)); return out(); }
        if (lr) { c.recruit.cursor = Math.max(0, Math.min(total - 1, c.recruit.cursor + lr)); return out(); }
        if (action === 'a') {
          const k = c.recruit.cursor;
          if (k < n) { const o = c.recruit.options[k]; c.run.roster.push(newMember(pack, o.species, o.level)); }
          finishStage(c); fx.push({ type: 'stageClear' });
        }
        return out();
      }
      case 'lost': {
        if (ud) { c.lost.cur = 1 - c.lost.cur; return out(); }
        if (action === 'a') {
          if (c.lost.cur === 0) { const b = c.battle; startBattle(c, b.stage, b.deploy, stageSeed(c)); fx.push({ type: 'start', mode: 'campaign', stage: b.stage }); }
          else { c.battle = null; c.inner = null; c.lost = null; toHub(c); }
        }
        return out();
      }
      case 'battle': case 'quick': return inner(c, fx, (T, m) => T.press(m, action));
      default: return out();
    }
  }
  function innerGame(c) {
    if (c.scene === 'quick') return host.quick;
    if ((c.scene === 'battle' || c.scene === 'lost' || c.scene === 'story' || c.scene === 'gain' || c.scene === 'loot' || c.scene === 'recruit') && c.battle) return stageGameOf(c.battle, c.run.starter);
    return null;
  }
  function inner(c, fx, f) {
    const g = innerGame(c);
    const r = f(g.tactics, c.inner);
    c.inner = r.model;
    for (const e of r.effects || []) {
      if (c.scene === 'quick' && e.type === 'title') { c.scene = 'title'; c.inner = null; c.cur = 0; fx.push(e); continue; }
      fx.push(e);
    }
    if (c.scene === 'battle' && c.inner.scene === 'result' && c.inner.result) {
      if (c.inner.result.winner === 0) { cleared(c); fx.push({ type: 'won', stage: c.battle.stage }); }
      else { c.scene = 'lost'; c.lost = { cur: 0 }; fx.push({ type: 'lost', stage: c.battle.stage }); }
    }
    return { model: c, effects: fx };
  }

  /* ---- pointer: a tap / click picks what is under it (the rows and cells of view.hits) ---- */
  function pointer(c0, ev) {
    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return { model: c0, effects: [] };
    if (c0.scene === 'battle' || c0.scene === 'quick') { const c = clone(c0); return inner(c, [], (T, m) => T.pointer(m, ev)); }
    const v = view(c0), click = ev.kind === 'click';
    if (c0.scene === 'story' || c0.scene === 'gain' || c0.scene === 'loot') return click ? press(c0, 'a') : { model: c0, effects: [] };
    const hit = (v.hits || []).find((r) => ev.x >= r.x && ev.y >= r.y && ev.x < r.x + r.w && ev.y < r.y + r.h);
    if (!hit) return { model: c0, effects: [] };
    const c = clone(c0);
    if (c.scene === 'starter' && c.confirm) { if (hit.kind !== 'yn') return { model: c0, effects: [] }; c.confirm.cur = hit.i; }
    else if (c.scene === 'recruit') c.recruit.cursor = hit.i;
    else if (c.scene === 'lost') c.lost.cur = hit.i;
    else if (c.scene === 'hub' && hit.kind === 'bag') { if (click) openBag(c); return { model: c, effects: [] }; }
    else if (c.scene === 'bag') { if (c.bagUi.mode === 'list') c.bagUi.cur = hit.i; else c.bagUi.mcur = hit.i; }
    else c.cur = hit.i;
    if (!click) return { model: c, effects: [] };
    return press(c, 'a');
  }

  function tick(c0) {
    if (c0.scene === 'battle' || c0.scene === 'quick') { const c = clone(c0); c.tick = (c.tick + 1) >>> 0; return inner(c, [], (T, m) => T.tick(m)); }
    const c = clone(c0); c.tick = (c.tick + 1) >>> 0;
    return { model: c, effects: [] };
  }

  /* ---- the view ---- */
  function memberView(m, extra = {}) { return { species: m.species, name: name(m.species), level: m.level, ...extra }; }
  function gridHits(n, cursorExtra) {
    const G = CGEOM.grid, hits = [];
    for (let i = 0; i < n; i++) hits.push({ i, x: G.x + (i % G.cols) * (G.w + 4), y: G.y + ((i / G.cols) | 0) * G.pitch, w: G.w, h: G.h });
    if (cursorExtra) hits.push({ i: n, ...CGEOM.chip });
    return hits;
  }
  function view(c) {
    const v = { scene: c.scene, tick: c.tick };
    switch (c.scene) {
      case 'title': {
        const rows = titleRows(c), g = CGEOM.titleMenu;
        v.title = { text: word('title'), sub: word('story'), menu: { rows, cursor: c.cur, ...g } };
        v.hits = rows.map((_, i) => ({ i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch }));
        return v;
      }
      case 'starter': {
        const S = CGEOM.starter;
        v.header = word('choose');
        v.starters = story.starters.map((s, i) => ({ species: s.species, name: name(s.species), level: s.level, x: S.xs[i], y: S.y, w: S.w, h: S.h, on: i === c.cur }));
        v.hits = v.starters.map((s, i) => ({ i, x: s.x - 6, y: s.y - 6, w: s.w + 12, h: s.h + 12 }));
        if (c.confirm) {
          const Y = CGEOM.yesNo;
          v.msg = [word('thisOne'), name(story.starters[c.cur].species)];
          v.menu = { rows: [{ id: 'yes', label: word('yes') }, { id: 'no', label: word('no') }], cursor: c.confirm.cur, ...Y };
          v.hits = [0, 1].map((i) => ({ kind: 'yn', i, x: Y.x, y: Y.y + i * Y.pitch, w: Y.w, h: Y.pitch }));
        }
        return v;
      }
      case 'hub': {
        const g = CGEOM.hub, last = Math.min(c.run.cleared, N - 1);
        v.header = word('story');
        v.rows = story.stages.slice(0, last + 1).map((s, i) => ({ id: s.id, no: word('stageNo', { n: i + 1 }), label: s.name, clear: i < c.run.cleared ? word('cleared') : '' }));
        v.menu = { cursor: c.cur, ...g };
        v.roster = c.run.roster.map((m) => memberView(m, { held: m.held | 0 }));
        v.hits = v.rows.map((_, i) => ({ i, x: g.x, y: g.y + i * g.pitch, w: g.w, h: g.pitch }));
        v.chip = { label: word('bag'), ...CGEOM.chip };                                  // (items track) the BAG
        v.hits.push({ kind: 'bag', i: -1, ...CGEOM.chip });
        return v;
      }
      case 'deploy': {
        v.header = story.stages[c.sel].name;
        v.count = word('deploy', { a: c.deploy.length, b: Math.min(DEPLOY, c.run.roster.length) });
        v.cells = c.run.roster.map((m, i) => memberView(m, { on: c.deploy.indexOf(i) >= 0 }));
        v.chip = { label: word('begin'), ...CGEOM.chip };
        v.cursor = c.cur; v.grid = CGEOM.grid;
        v.hits = gridHits(v.cells.length, true);
        return v;
      }
      case 'gain': {
        v.header = word('story');
        v.cells = c.gain.rows.map((r) => ({ species: r.species, name: name(r.species), level: r.level, exp: word('expGain', { n: r.exp }), mark: r.evolved ? word('evolved') : r.up ? word('lvUp') : '' }));
        v.grid = CGEOM.grid; v.cursor = -1;
        v.chip = { label: word('next'), ...CGEOM.chip };
        return v;
      }
      case 'bag': return bagView(c, v);
      case 'loot': {
        v.header = word('obtained');
        v.cells = c.loot.items.map((it) => { const inf = kit.info(it.id); return { item: it.id, name: inf.name, exp: it.src === 'drop' ? word('dropped') : word('spoils') }; });
        v.grid = CGEOM.grid; v.cursor = -1;
        v.chip = { label: word('next'), ...CGEOM.chip };
        return v;
      }
      case 'recruit': {
        v.header = word('recruit');
        v.cells = c.recruit.options.map((o) => ({ species: o.species, name: name(o.species), level: o.level, on: false }));
        v.chip = { label: word('skip'), ...CGEOM.chip };
        v.cursor = c.recruit.cursor; v.grid = CGEOM.grid;
        v.hits = gridHits(v.cells.length, true);
        return v;
      }
      case 'story': {
        const g = innerGame(c);
        if (g && c.inner) v.inner = g.tactics.view(c.inner);
        if (v.inner) { delete v.inner.result; delete v.inner.turnTag; v.inner.cursor = null; }
        v.msg = c.pages.lines[c.pages.i].slice();
        return v;
      }
      case 'lost': {
        const g = innerGame(c);
        v.inner = g.tactics.view(c.inner);
        delete v.inner.result;
        v.msg = pagesOf(host.msg('result.lose', { foeName: g.env.foeName }))[0] || [];
        const Y = CGEOM.yesNo;
        v.menu = { rows: [{ id: 'retry', label: word('retry') }, { id: 'back', label: word('back') }], cursor: c.lost.cur, ...Y, x: 170, w: 56 };
        v.hits = [0, 1].map((i) => ({ i, x: 170, y: Y.y + i * Y.pitch, w: 56, h: Y.pitch }));
        return v;
      }
      case 'battle': case 'quick': {
        v.inner = innerGame(c).tactics.view(c.inner);
        v.mode = v.inner.mode;
        return v;
      }
      default: return v;
    }
  }

  /** What boot.js stores now (or null: nothing to store). The campaign: the run + the battle in progress (the seed and every sim command, so a reload
   *  mid-stage resumes mid-stage). The quick battle: model.js's suspend record (as before). */
  function saveRecord(c) {
    if (c.scene === 'quick') {
      if (!c.inner || c.inner.scene !== 'map' || !c.inner.sim) return null;
      if (c.inner.sim.over) return { key: 'quick', record: null };
      const cmds = host.quick.tactics.commands(c.inner);
      return cmds.length ? { key: 'quick', record: { v: 1, seed: c.inner.seed >>> 0, commands: cmds } } : null;
    }
    if (!c.run) return null;
    let battle = null;
    if (c.scene === 'battle' && c.inner && c.inner.sim && c.inner.sim.over) return null;          // the stage just ended: the save waits for the hub
    if (c.scene === 'battle' && c.battle && c.inner && c.inner.sim && !c.inner.sim.over) {
      battle = { stage: c.battle.stage, deploy: c.battle.deploy.slice(), roster: clone(c.battle.roster), seed: c.battle.seed, bag: clone(c.battle.bag || {}), commands: stageGameOf(c.battle, c.run.starter).tactics.commands(c.inner) };
    }
    if (c.scene !== 'battle' && c.scene !== 'hub' && c.scene !== 'deploy' && c.scene !== 'title' && c.scene !== 'bag') return null;     // mid-reward: the save waits for the hub
    return { key: 'campaign', record: { run: clone(c.run), battle } };
  }
  function stage(c) { const g = innerGame(c); return g && c.inner ? { game: g, model: c.inner } : null; }

  return { init, press, pointer, tick, view, saveRecord, stage, titleRows, CGEOM };
}
