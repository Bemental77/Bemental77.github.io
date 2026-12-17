// pokemonTactics/js/teachy_game.js -- the TEACHY TV's host side (campaign_game.js wires it; RULES.md "The Teachy TV and HOW TO PLAY"):
//
//   const TV = createTeachyHost({ kit, uvKit: () => kits.uv || null, region: (id) => regions[id] || null, toKit: frlgToKit, wildAt })
//   (wildAt(zone, field, foes, members, bag): game.js buildWildStage on the zone's own kit, with a new battle's rules)
//   TV.teachy()          -> null (no Ultra Violet ROM yet, or its Teachy TV data did not read) or { item (the kit's id of the old man's gift), titles,
//                           cancel, screens: [[{ lines }] per ROM program] }: the ROM's programs as the TV's message box shows them (two lines a screen)
//   TV.picture()         -> the TV picture (teachy.js teachyPicture) or null
//   TV.pocketName(p)     -> SoulGold's name of bag pocket p (the kit's numbering), '' when the table did not read
//   TV.tipSeen(k) / TV.markTip(k) / TV.loadTips(obj) / TV.tips()   the browser's record of the hints already shown (boot.js keeps it in localStorage)
//   TV.demo(run, kind)   -> a 240x160 frame for a HOW TO CATCH demo page ('menu' | 'balls' | 'aim'), or null: a real wild battle of the run's zone,
//                           built by the zone's own wildGame and driven through the stage model's own press (the lead member against the first
//                           Pokemon of the zone's first wild table, a Poke Ball in the bag), drawn by that stage's own screen.js
//   TV.attach(c, v)      the render-time extras of a TV view (the picture, a demo frame): campaign_game.js render, never the model
// Pure ES module: no DOM, no clock, no storage.

import { readTeachy, teachyPicture, pocketNamesSg, TEACHY } from './teachy.js';
import { textScreens } from './scene_screen.js';
import { OPS_FRLG } from './script_ops_frlg.js';
import { romText } from './story.js';
import { clamp, CELL } from './camera.js';

export function createTeachyHost({ kit, uvKit, region, toKit, wildAt }) {
  let data, pic, pockets;
  const seen = new Set();
  function teachy() {
    const uk = uvKit();
    if (!uk) return null;
    if (data === undefined) {
      try {
        const t = readTeachy(uk.rom), item = toKit(uk.rom, kit.items)(TEACHY.item);
        data = item > 0 ? { item, titles: t.titles.map((a) => romText(uk.rom, a)), cancel: romText(uk.rom, t.cancel),
          screens: t.programs.map((p) => p.texts.flatMap((a) => textScreens(uk.rom, OPS_FRLG, a).map((s) => ({ lines: s.lines.slice(0, 2) })).filter((s) => s.lines.some((l) => String(l).trim())) /* a page break's empty screen is skipped */)), raw: t } : null;
      } catch (_e) { data = null; }
    }
    return data;
  }
  function picture() { const t = teachy(); if (!t) return null; if (!pic) pic = teachyPicture(t.raw); return pic; }
  function pocketName(p) {
    if (pockets === undefined) { try { pockets = pocketNamesSg(kit.rom).map((a) => romText(kit.rom, a).trim()); } catch (_e) { pockets = null; } }
    return pockets && pockets[p] ? pockets[p] : '';
  }
  /* ---- the HOW TO CATCH demo frames ---- */
  const frames = new Map();
  /** the ball shown: the run's own first ball (bag order), else the kit's first ball item */
  const isBall = (k) => { const i = kit.items.info(k); return !!(i && i.ball > 0); };
  function ballOf(run) { const own = Object.keys(run.bag || {}).map(Number).filter((k) => (run.bag[k] | 0) > 0 && isBall(k)).sort((a, b) => a - b); if (own.length) return own[0]; for (let k = 1; k < 64; k++) if (isBall(k)) return k; return 0; }
  function demo(run, kind) {
    if (!run || !run.roster || !run.roster.length) return null;
    const zone = run.region, R = region(zone);
    if (!R || !R.region) return null;
    const lead = run.roster[0], key = zone + '|' + lead.species + '|' + lead.level + '|' + kind;
    if (frames.has(key)) return frames.get(key);
    let out = null;
    let all = {};
    try { all = build(R, lead, ballOf(run)) || {}; } catch (_e) { all = {}; }
    for (const k of ['menu', 'balls', 'aim']) frames.set(zone + '|' + lead.species + '|' + lead.level + '|' + k, all[k] || null);
    out = all[kind] || null;
    return out;
  }
  function build(R, lead, ball) {
    const ni = R.region.nodes.findIndex((n) => n.wild && n.field && n.wild.slots && n.wild.slots.length);
    if (ni < 0) return {};
    const n = R.region.nodes[ni], slot = n.wild.slots[0];
    if (!ball) return {};
    const foes = [{ species: slot.species, level: slot.min }], members = [{ species: lead.species, level: lead.level, exp: 0 }];
    // the field: the route's own; the wild Pokemon at the middle of its rectangle (else where the route puts it), the player's lead 2 cells beside
    // it (the first such cell where the battle opens with THROW offered)
    const f0 = n.field, r = f0.rect, mid = [r.x + (r.w >> 1), r.y + (r.h >> 1)];
    const inR = (p) => p[0] >= r.x && p[1] >= r.y && p[0] < r.x + r.w && p[1] < r.y + r.h;
    let best = {};
    for (const foe of [mid, f0.foe]) for (const [dx, dy] of [[2, 0], [-2, 0], [1, 1], [-1, 1], [0, 2], [1, 0], [-1, 0], [0, 1]]) {
      const p = [foe[0] + dx, foe[1] + dy];
      if (!inR(p) || !inR(foe)) continue;
      let g;
      try { g = wildAt(R.id, { ...f0, foe, player: p }, foes, members, { [ball]: 5 }); } catch (_e) { continue; }
      let got = null;
      try { got = drive(g, ball); } catch (_e) { got = null; }
      if (got && got.aim) return got;
      if (got && Object.keys(got).length > Object.keys(best).length) best = got;
    }
    return best;
  }
  /** the stage as FIGHT begins it (no intro), the lead chosen, its own cell chosen again (the action menu), THROW, the Poke Ball, the aim */
  function drive(g, ball) {
    const T = g.tactics;
    let m = T.preview(1);
    const s = m.sim, me = s.units.find((u) => u.side === 0 && u.cell >= 0), wild = s.units.find((u) => u.side === 1 && u.cell >= 0);
    if (!me || !wild) return null;
    const settle = () => { for (let i = 0; i < 600 && T.busy(m); i++) m = T.tick(m).model; };
    // the camera: the wild Pokemon 56 px from the left; 48 px from the top beside the action menu, 58 px (between the caption and the windows) on
    // the ball list and the aim
    const W = g.stage.raw.w, wx = wild.cell % W, wy = (wild.cell / W) | 0;
    const look = (top) => { const cam = clamp({ x: wx * CELL - 56, y: wy * CELL - top }, W, g.stage.raw.h); m = { ...m, cam, camGoal: cam }; };
    const shot = (top) => { look(top); return g.screen.render(T.view(m)); };
    m = { ...m, cursor: me.cell }; m = T.press(m, 'a').model; settle();
    m = { ...m, cursor: me.cell }; m = T.press(m, 'a').model; settle();
    let v = T.view(m);
    const rows = v.menu ? v.menu.rows : [], th = rows.findIndex((r) => r.id === 'throw');
    if (th < 0 || rows[th].disabled) return null;
    m = { ...m, menu: { ...m.menu, cursor: th } };
    const out = { menu: shot(48) };
    m = T.press(m, 'a').model;
    v = T.view(m);
    const bl = v.items && v.items.rows ? v.items.rows.findIndex((r) => r.id === ball) : -1;
    if (bl < 0) return out;
    m = { ...m, menu: { ...m.menu, cursor: bl } };
    out.balls = shot(58);
    m = T.press(m, 'a').model;
    if (!m.target || !m.target.cells) return out;
    const wi = m.target.cells.indexOf(wild.cell);
    if (wi < 0) return out;
    m = { ...m, target: { ...m.target, i: wi }, cursor: wild.cell };
    look(58); v = T.view(m);
    if (!v.catchCast) return out;
    out.aim = g.screen.render(v);
    return out;
  }
  function attach(c, v) {
    if (!v || !v.tv) return v;
    if (v.tv.kind === 'teachy') v.tv.picture = picture();
    if (v.tv.site && v.tv.site.demo) v.tv.frame = demo(c.run, v.tv.site.demo);
    return v;
  }
  return {
    teachy, picture, pocketName, demo, attach,
    tipSeen: (k) => seen.has(k), markTip: (k) => { seen.add(k); }, loadTips: (o) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) if (o[k]) seen.add(k); }, tips: () => Object.fromEntries([...seen].map((k) => [k, 1])),
  };
}
