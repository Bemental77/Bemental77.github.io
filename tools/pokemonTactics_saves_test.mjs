// tools/pokemonTactics_saves_test.mjs -- the saves, the title and the campaign screens (the saves track).
//   node tools/pokemonTactics_saves_test.mjs                    Node checks (the ROM from gba/gbaWasm/roms; Ultra Violet for the Kanto zone)
//   TACTICS_BROWSER=1 node tools/pokemonTactics_saves_test.mjs  + the page: backups, EXPORT / IMPORT, a refused write, two tabs, the A-swallow
// Each block names the finding it pins (F-numbers of the 2026-12 audit).
import fs from 'node:fs';
import path from 'node:path';
import { makeCounter, readRom, tmod, tfile, root, J, startServer, stopServer, reapLeaks, BASE, CDP0, sleep } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics saves');
const JF = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const uvPath = path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const uvb = fs.existsSync(uvPath) ? fs.readFileSync(uvPath) : null;
const { buildCampaignGame } = await tmod('campaign_game.js');
const G = buildCampaignGame({ rom: readRom(), manifest: JF(tfile('stage.manifest.json')), storyManifest: JF(tfile('story.manifest.json')), textManifest: JF(path.join(root, 'pokemonarena', 'text_manifest.json')), ...(uvb ? { uv: new Uint8Array(uvb.buffer, uvb.byteOffset, uvb.length) } : {}) });
const { C, story } = G, pack = G.kit.pack, SW = G.saveWorld;
const P = await tmod('progress.js');
const { newMember, encodeSave, decodeSave, SAVE_SCHEMA, MAX_BOX } = P;
const CM = await tmod('campaign.js');
const { word } = await tmod('words.js');
const cl = (o) => JSON.parse(JSON.stringify(o));
const press = (m, ...as) => { for (const a of as) m = C.press(m, a).model; return m; };
const rowsOf = (m) => C.titleRows(m).map((r) => r.id);
function toTitleRow(m, id) { for (let i = 0; i < 12 && C.titleRows(m)[m.cur].id !== id; i++) m = C.press(m, 'down').model; return m; }
/** NEW GAME -> (zone) JOHTO -> (CLASSIC / CASUAL: the default) -> the first starter -> YES */
function newRun(seed = 3) { let m = C.init({ seed }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model; return press(m, 'a', 'a'); }
function walkTo(m, id) {
  // (v2 merge) a stage id names the node that holds it (stage 0, the friend's battle, is on the start node: already there, A opens its menu)
  const si = story.stages.findIndex((s) => s.id === id);
  const n = G.region.nodes.find((x) => x.id === id) || G.region.nodes.find((x) => (x.stages || []).some((s) => s === si || s === id));
  if (m.scene === 'world' && m.run && m.run.at === n.id && !m.wmenu) return C.press(m, 'a').model;
  m = C.pointer(m, { kind: 'click', x: n.cx, y: n.cy }).model;
  for (let i = 0; i < 400 && m.scene === 'world' && m.walk; i++) m = C.tick(m).model;
  return m;
}
const savedOf = (m) => { const r = C.saveRecord(m); return decodeSave(pack, encodeSave(r.record.run, r.record.battle, 1, r.record.after || null), story.stages.length, SW); };

/* ---------------------------------------------------------------- F98: the title's rows never crowd (pitch >= the font's 13 px + 1) */
{
  for (let n = 1; n <= CM.TITLE_MAX; n++) { const g = CM.titleGeom(n); c.ok(g.pitch >= 14 && g.y + n * g.pitch <= 160, 'F98: ' + n + ' title rows: pitch ' + g.pitch + ' >= 14 and inside the picture', J(g)); }
  const full = C.init({ seed: 1, saved: savedOf(newRun()), quick: { v: 1, seed: 1, commands: [{ t: 'end' }] }, held: { region: 'kanto-uv', ready: true, run: null } });
  c.ok(rowsOf(full).length <= CM.TITLE_MAX, 'F98: the fullest title (CONTINUE, held run, quick resume) has at most ' + CM.TITLE_MAX + ' rows', J(rowsOf(full)));
}

/* ---------------------------------------------------------------- F95: CONTINUE and a suspended quick battle are two rows; the quick battle has RETREAT */
{
  const saved = savedOf(newRun());
  const t = C.init({ seed: 1, saved, quick: { v: 1, seed: 5, commands: [{ t: 'end' }] } });
  const rows = C.view(t).title.menu.rows;
  c.eq(rows[0].id, 'continue', 'F95: with a suspended quick battle the campaign\'s CONTINUE is still the first row');
  const q = rows.find((r) => r.id === 'quick');
  c.eq(q && q.label, word('resumeQuick'), 'F95: the quick battle has its own row, RESUME QUICK BATTLE');
  // a fresh quick battle: its map menu offers RETREAT, and RETREAT -> YES ends it: back to the title, its suspend erased
  let m = toTitleRow(C.init({ seed: 2 }), 'quick'); m = C.press(m, 'a').model;
  const Q = G.quick.tactics;
  for (let i = 0; i < 400 && (Q.busy(m.inner) || m.inner.mode !== 'free'); i++) m = C.tick(m).model;
  m = C.press(m, 'start').model;
  const mr = Q.view(m.inner).menu;
  c.ok(mr && mr.rows.some((r) => r.id === 'gxRetreat'), 'F95: the quick battle\'s map menu has RETREAT', J(mr && mr.rows.map((r) => r.id)));
  if (mr) {
    for (let g = 0; g < 12 && Q.view(m.inner).menu.rows[Q.view(m.inner).menu.cursor].id !== 'gxRetreat'; g++) m = C.press(m, 'down').model;
    m = C.press(m, 'a').model; m = C.press(m, 'up').model;                       // the confirm opens on NO: up = YES
    const r = C.press(m, 'a');
    c.eq(r.model.scene, 'title', 'F95: RETREAT -> YES leaves the quick battle for the title');
    c.ok(r.effects.some((e) => e.type === 'quickQuit'), 'F95: ... and asks the page to erase its suspend (quickQuit)');
    c.eq(C.saveRecord(r.model), null, 'F95: nothing is written for a quick battle that was quit');
  }
}

/* ---------------------------------------------------------------- F94 / F61: NEW GAME never erases a run without asking */
{
  const saved = savedOf(newRun());
  let t = toTitleRow(C.init({ seed: 1, saved }), 'new');
  t = C.press(t, 'a').model;
  if (t.scene === 'zone') t = C.press(t, 'a').model;                          // JOHTO: the zone of the saved run
  c.eq([t.scene, !!t.ask, t.ask && t.ask.lines], [t.scene, true, [word('eraseJohto'), word('eraseOk')]], 'F94: NEW GAME in the zone of the saved run asks YOUR JOHTO RUN WILL BE ERASED. / START A NEW GAME?');
  c.eq(t.ask && t.ask.cur, 0, 'F94: the question opens on NO');
  const no = C.press(t, 'a');
  c.ok(!no.model.ask && no.model.scene !== 'starter' && !no.effects.some((e) => e.type === 'newRun'), 'F94: NO keeps the run (no starter screen, no newRun)', J([no.model.scene, no.effects]));
  c.ok(no.model.saved && no.model.saved.run, 'F94: ... and CONTINUE still has it');
  let y = C.press(C.press(t, 'down').model, 'a').model;
  c.eq(y.scene, 'fmode', 'F94: YES goes on (to CLASSIC / CASUAL, then the starter)');
  y = C.press(y, 'a').model;
  c.eq(y.scene, 'starter', 'F94: ... then the starter');
  const fin = C.press(C.press(y, 'a').model, 'a');
  const nr = fin.effects.find((e) => e.type === 'newRun');
  c.ok(nr && nr.keep === false && nr.region === 'johto', 'F94: the new Johto run replaces the Johto run (keep: false; the page keeps the old one aside as .old)', J(nr));
  if (G.order.includes('kanto-uv')) {
    let k = toTitleRow(C.init({ seed: 1, saved }), 'new'); k = C.press(k, 'a').model;
    k = C.press(C.press(k, 'down').model, 'a').model;                          // KANTO
    c.ok(!k.ask, 'F61: NEW GAME in ANOTHER zone asks nothing (the Johto run is not erased)', J(k.ask));
    if (k.scene === 'fmode') k = C.press(k, 'a').model;
    const kk = C.press(C.press(k, 'a').model, 'a');
    const e2 = kk.effects.find((e) => e.type === 'newRun');
    c.ok(e2 && e2.keep === true, 'F61: ... and the Johto run moves to the held slot (keep: true)', J(e2));
  }
}

/* ---------------------------------------------------------------- F155: play time + CONTINUE's summary */
{
  let m = newRun();
  const t0 = m.run.time | 0;
  for (let i = 0; i < 120; i++) m = C.tick(m).model;
  c.eq((m.run.time | 0) - t0, 120, 'F155: the run\'s play time counts the frames played');
  m.run.time = Math.ceil(59.7275 * 60 * 75);                                // 1 h 15 min
  const t = C.init({ seed: 1, saved: savedOf(m) });
  const s = C.view(t).title.summary;
  c.ok(s && s.zone && s.place && s.story && s.time === word('playTime', { a: 1, b: 15 }) && s.party.length === m.run.roster.length, 'F155: CONTINUE shows the zone, the place, the story so far, TIME 1:15 and the party', J(s));
  c.eq(CM.playClock(Math.ceil(59.7275 * 60 * 5)), { h: 0, m: 5 }, 'F155: 5 minutes of frames is 0:05');
  const v0 = C.view(C.init({ seed: 1, saved: (() => { const x = cl(m); x.run.time = Math.ceil(59.7275 * 60 * 5); return savedOf(x); })() })).title.summary;
  c.eq(v0 && v0.time, word('playTime0', { a: 0, b: 5 }), 'F155: minutes under 10 keep two digits (TIME 0:05)');
}

/* ---------------------------------------------------------------- F172: stages saved by id; 4 -> 5 -> 6 -> 7 -> 8; a changed stage drops its battle */
{
  const m = newRun();
  const r = C.saveRecord(m).record;
  const raw = JSON.parse(encodeSave(r.run, null, 1));
  c.eq(raw.v, SAVE_SCHEMA, 'F172: the save is schema ' + SAVE_SCHEMA);
  c.eq(SAVE_SCHEMA, 10, 'F172: schema 10 (5 = the story state; 6 = [mart] money, the PC box, the dex; 7 = stage ids, play time, the result screens; 8 = the story track\'s stage order, 9 = [ow-wild] + (ow-sight) the overworld encounters, [t5] 10 = the member\'s genes / own moves / PP / status)');
  // (v2 merge) a schema 4-7 Johto save counts in the order before the friend's battle (stage 0 since schema 8): a run with no Johto story state
  // (this one: the world-map campaign) is renumbered + 1 (progress.js REORDER_8); everything else as it was
  for (const v of [4, 5, 6, 7]) {
    const old = JSON.parse(JSON.stringify(raw)); old.v = v; delete old.run.last; delete old.run.time; delete old.run.box;
    // [t5-fix] a TRUE old member: none of the fields the t5 port added (a new-build run carries them; a save written before it cannot)
    const T5F = ['iv', 'ev', 'nature', 'gender', 'ability', 'moves', 'pp', 'st', 'sc'];
    old.run.roster = old.run.roster.map((x) => { const y = { ...x }; for (const f of T5F) delete y[f]; return y; });
    const dv = decodeSave(pack, JSON.stringify(old), story.stages.length, SW);
    c.ok(dv && dv.migrated && dv.run.cleared === old.run.cleared + (old.run.story && old.run.story.johto ? 0 : 1), 'F172: a schema-' + v + ' save still loads (migrated; its stages renumbered into the schema-8 order)', J(dv && [dv.migrated, dv.run.cleared]));
    c.ok(dv && dv.run.roster.length === old.run.roster.length && dv.run.roster.every((x) => T5F.every((f) => x[f] === undefined)), '[t5-fix] F172: its members have none of the new fields and load as they were (schema ' + v + ')');
    const cm = dv && C.press(C.init({ seed: 1, saved: { run: dv.run, battle: null, at: 0 } }), 'a').model;
    c.ok(cm && (cm.scene === 'world' || cm.scene === 'ow') && cm.run.roster.every((x) => G.stats(x).maxHp > 0), '[t5-fix] F172: CONTINUE on that schema-' + v + ' save reaches the map, its members\' stats read', J(cm && cm.scene));
  }
  // a save whose last cleared stage is named by id: the index follows the id
  const run2 = cl(r.run); run2.cleared = 1; run2.last = story.stages[0].id;
  const d = decodeSave(pack, encodeSave(run2, null, 1), story.stages.length, SW);
  c.eq(d && d.run.cleared, 1, 'F172: run.last (a stage id) restores cleared');
  // a story battle saved against a stage whose manifest changed is set aside, not replayed into a different stage
  // (v2 merge) stage 0 is the friend's battle on the start node (New Bark): the run is already there, A opens its menu, A its stage row
  const n0 = G.region.nodes.find((x) => (x.stages || []).some((s) => s === 0 || s === story.stages[0].id)).id;
  let b = newRun(); if (b.run.at !== n0) b = walkTo(b, n0); b = C.press(b, 'a').model; if (b.scene === 'world') b = C.press(b, 'a').model; for (let g = 0; g < 20 && b.cur !== b.run.roster.length; g++) b = C.press(b, 'right').model; b = C.press(b, 'a').model;
  c.eq(b.scene, 'battle', 'F172: a story battle is running');
  const rb = C.saveRecord(b).record;
  c.ok(rb.battle && rb.battle.stageId === story.stages[0].id && /^[0-9a-f]{8}$/.test(rb.battle.sum), 'F172: the battle is saved with its stage id and the stage\'s manifest sum', J(rb.battle && [rb.battle.stageId, rb.battle.sum]));
  const ok = decodeSave(pack, encodeSave(rb.run, rb.battle, 1), story.stages.length, SW);
  c.ok(ok && ok.battle && !ok.dropped, 'F172: the same stage loads its battle');
  const changed = decodeSave(pack, encodeSave(rb.run, { ...rb.battle, sum: '00000000' }, 1), story.stages.length, SW);
  c.ok(changed && changed.battle === null && changed.dropped === 'stage-changed', 'F172: a changed stage drops the battle (dropped: stage-changed), the run still loads', J(changed && [changed.battle, changed.dropped]));
  const cont = C.press(C.init({ seed: 1, saved: changed }), 'a').model;
  c.eq([cont.scene, cont.wmsg], ['world', [word('stageChanged'), word('battleSetAside')]], 'F172: CONTINUE says so in the picture');
}

/* ---------------------------------------------------------------- F167: a reload on the result screens never replays the battle or counts it twice */
function journey(seed, k) {
  let m = C.init({ seed }); m = C.press(m, 'a').model; if (m.scene === 'zone') m = C.press(m, 'a').model; if (m.scene === 'fmode') m = C.press(m, 'a').model;
  for (let g = 0; g < 6 && m.cur !== k; g++) m = C.press(m, 'right').model;
  m = press(m, 'a', 'a'); m = walkTo(m, story.stages[0].id); m = C.press(m, 'a').model;
  for (let g = 0; g < 20 && m.cur !== m.run.roster.length; g++) m = C.press(m, 'right').model;
  m = C.press(m, 'a').model;
  const p = makePlayer(C.stage(m).game);
  const fx = [];
  for (let i = 0; i < 300000 && m.scene === 'battle'; i++) { const a = p.next(m.inner); if (a === null) break; const r = a === 'tick' ? C.tick(m) : C.press(m, a); fx.push(...r.effects); m = r.model; }
  return { m, fx };
}
{
  let won = null;
  for (let seed = 1; seed <= 12 && !won; seed++) for (let k = 0; k < 3 && !won; k++) { const j = journey(seed, k); if (j.m.scene === 'story' && j.m.run.cleared === 1) won = j; }
  c.ok(!!won, 'F167: a Node journey wins stage 1');
  if (won) {
    const wonFx = won.fx.filter((e) => e.type === 'won');
    c.eq(wonFx.length, 1, 'F167: the win is one won effect');
    c.ok(wonFx[0] && typeof wonFx[0].id === 'string' && wonFx[0].id.length > 0, 'F167: ... carrying the battle\'s id (the page counts an id once)', J(wonFx[0]));
    for (let m = won.m, n = 0; n < 30 && m.scene !== 'world'; n++) {
      const r = C.saveRecord(m);
      c.ok(r && r.record.battle === null && r.record.after && r.record.after.scene === m.scene && r.record.run.cleared === 1, 'F167: on ' + m.scene + ' the save holds the run WITH the reward and no battle (after: ' + m.scene + ')', J(r && [r.record.battle, r.record.after && r.record.after.scene, r.record.run.cleared]));
      const back = savedOf(m);
      const re = C.press(C.init({ seed: 9, saved: back }), 'a');
      c.eq([re.model.scene, re.model.run.cleared, re.model.run.roster.length], [m.scene, 1, m.run.roster.length], 'F167: CONTINUE from ' + m.scene + ' comes back to ' + m.scene + ' (the same rewards, no replay)');
      c.ok(!re.effects.some((e) => e.type === 'won'), 'F167: ... and counts no second win');
      m = C.press(m, 'a').model;
    }
  }
}

/* ---------------------------------------------------------------- F97: the A that ends a battle cannot pick the next screen */
{
  const m = newRun(); m.run.roster.push(newMember(pack, 16, 5));
  const w = cl(m); Object.assign(w, { scene: 'recruit', recruit: { options: [{ species: 16, level: 4 }, { species: 19, level: 3 }], cursor: 2 } });
  c.eq(C.view(w).cursor, 2, 'F97: RECRUIT\'s cursor can sit on SKIP (index = options)');
  const skip = C.press(w, 'a').model;
  c.eq(skip.run.roster.length, m.run.roster.length, 'F97: one A on SKIP recruits nobody');
  // arriving at a stage node opens its menu; one A opens DEPLOY, never the battle
  let a = walkTo(newRun(), story.stages[0].id);
  a = C.press(a, 'a').model;
  c.eq(a.scene, 'deploy', 'F97: one A at a stage opens DEPLOY, not the battle');
  c.eq(a.cur, a.run.roster.length, 'F97: DEPLOY opens on BEGIN (a second A starts the battle)');
}

/* ---------------------------------------------------------------- F64 / F144: the node menu scrolls, every stage has its own title, a preview */
{
  const titles = story.stages.map((s, i) => C.stageTitle(newRun(), i));
  c.eq(new Set(titles).size, titles.length, 'F64: every Johto stage has a distinct menu title', J(titles));
  let m = newRun(); m.run.cleared = 1; m = walkTo(m, story.stages[1].id); if (!m.wmenu) m = C.press(m, 'a').model;
  const v = C.view(m);
  c.ok(v.menu.rows.length <= C.CGEOM.wmenu.max, 'F64: at most ' + C.CGEOM.wmenu.max + ' rows are drawn', v.menu.rows.length);
  c.ok(v.menu.total > v.menu.rows.length ? v.menu.down === true : true, 'F64: a longer menu shows the {DOWN} arrow');
  let s = m; for (let i = 0; i < 12; i++) s = C.press(s, 'down').model;
  const vs = C.view(s);
  c.ok(vs.menu.cursor >= 0 && vs.menu.cursor < vs.menu.rows.length, 'F64: the cursor stays inside the drawn rows as the menu scrolls', J([vs.menu.cursor, vs.menu.top]));
  const stageRow = C.view(m).menu.rows.find((r) => r.id === 'stage');
  c.ok(stageRow && stageRow.label === C.stageTitle(m, stageRow.stage), 'F64: a stage row is its own trainer title', J(stageRow));
  const pv = C.view(m).preview;
  c.ok(pv && pv.place && pv.goal && pv.foes && /^\{LV\}\d+(-\d+)?$/.test(pv.levels), 'F144: the stage under the cursor is previewed (place, goal, foes, levels)', J(pv));
}

/* ---------------------------------------------------------------- F38 / F63: NEXT objective; the squares that are not nodes step back */
{
  const m = newRun(), v = C.view(m);
  c.ok(v.next && v.next.label === word('nextGoal') && v.next.place && v.next.title, 'F38: the map says NEXT, where and whom', J(v.next));
  const f = G.render(m).rgba, pic = C.region.picture ? C.region.picture.rgba : null;
  // a pixel far from every node box: darker than the region picture there
  const nodes = v.nodes; let probe = null;
  for (let y = 30; y < 150 && !probe; y += 3) for (let x = 4; x < 236 && !probe; x += 3) if (!nodes.some((n) => x >= n.box.x - 3 && x < n.box.x + n.box.w + 3 && y >= n.box.y - 3 && y < n.box.y + n.box.h + 3) && !(v.marker && Math.abs(x - v.marker.x) < 20 && Math.abs(y - v.marker.y) < 30) && !(x > 120 && y < 40)) probe = [x, y];
  if (pic && probe) { const o = (probe[1] * 240 + probe[0]) * 4; c.ok(f[o] + f[o + 1] + f[o + 2] < pic[o] + pic[o + 1] + pic[o + 2], 'F63: a square that is no node is dimmed (BLDY)', J([probe, [f[o], f[o + 1], f[o + 2]], [pic[o], pic[o + 1], pic[o + 2]]])); }
  else c.ok(!!probe, 'F63: found an off-node pixel to probe', J(probe));
  // F63: the Kanto (Ultra Violet) picture covers the whole 240x160: no black backdrop / white rule band at any edge (the map's own edge tiles fill it)
  const kp = G.regions && G.regions['kanto-uv'] ? G.regions['kanto-uv'].region.picture.rgba : null;
  if (kp) {
    const k = (x, y) => { const o = (y * 240 + x) * 4; return kp[o] + ',' + kp[o + 1] + ',' + kp[o + 2]; };
    const band = (pts) => new Set(pts.map(([x, y]) => k(x, y))).size <= 2 && pts.some(([x, y]) => k(x, y) === '0,0,0' || k(x, y) === '255,255,255');
    const cols = [0, 8, 16, 20, 224, 232, 239].filter((x) => band(Array.from({ length: 160 }, (_, y) => [x, y])));
    const rws = [0, 8, 15].filter((y) => band(Array.from({ length: 240 }, (_, x) => [x, y])));
    c.ok(!cols.length && !rws.length, 'F63: the Kanto world picture has no black / white frame band at its edges', J({ cols, rws }));
  } else c.ok(true, 'F63: (no Ultra Violet ROM: the Kanto picture check is skipped)');
}

/* ---------------------------------------------------------------- F21 / F42: the summary pages; RECRUIT shows what it gets */
{
  let m = newRun(); m = C.press(m, 'a').model;
  for (let g = 0; g < 20 && C.menuRows(m, m.wsel)[m.wmenu.cursor].id !== 'party'; g++) m = C.press(m, 'down').model;
  m = press(m, 'a', 'a');
  c.ok(m.scene === 'party' && m.party.menu && m.party.menu.cur === 0, '[party] PARTY -> A on a member: its menu (SUMMARY / SWITCH / ITEM / CANCEL), on SUMMARY', J(m.party));
  m = press(m, 'a');
  c.eq(m.scene, 'member', 'F21: PARTY -> a member -> SUMMARY opens its summary');
  const v0 = C.view(m);
  c.ok(v0.page === 0 && v0.member.types.length && v0.member.ability && v0.member.nature && v0.member.stats.length === 5 && Number.isInteger(v0.member.toNext), 'F21: INFO: types, ability, nature, EXP, to next, stats', J(v0.member && { t: v0.member.types, a: v0.member.ability, n: v0.member.nature }));
  const m1 = C.press(m, 'right').model, v1 = C.view(m1);
  c.ok(v1.page === 1 && v1.member.moves.every((mv) => Number.isInteger(mv.power) && Number.isInteger(mv.acc) && mv.maxPp > 0), 'F21: RIGHT: MOVES with type, PP, power, accuracy', J(v1.member.moves));
  c.ok(v1.msg && v1.msg.length > 0, 'F21: ... and the ROM description of the move under the cursor');
  const rc = cl(m); Object.assign(rc, { scene: 'recruit', recruit: { options: [{ species: 16, level: 4 }], cursor: 0 } });
  const d = C.view(rc).detail;
  c.ok(d && d.types.length && d.stats.length === 5 && d.moves.length > 0 && d.hp > 0, 'F42: RECRUIT shows the candidate\'s types, HP, stats and moves', J(d));
}

/* ---------------------------------------------------------------- F66: the BOX; a full party sends a recruit to the box */
{
  let m = newRun();
  while (m.run.roster.length < P.MAX_ROSTER) m.run.roster.push(newMember(pack, 16, 5));
  const r = cl(m); Object.assign(r, { scene: 'recruit', recruit: { options: [{ species: 19, level: 3 }], cursor: 0 }, reward: { kind: 'story', stage: 1, node: m.run.at } });
  const full = C.view(r).full;
  c.eq(full, [word('partyFull'), word('toBox')], 'F66: a full party: RECRUIT says the recruit goes to the box');
  const after = C.press(r, 'a').model;
  c.ok((after.run.box || []).some((x) => x.species === 19) && after.run.roster.length === P.MAX_ROSTER, 'F66: the recruit went to the box', J([after.run.roster.length, (after.run.box || []).map((x) => x.species)]));
  c.eq(MAX_BOX, P.BOX_MAX, 'F66: the box is the one PC box ([catch] run.box): it holds BOX_MAX (420, the ROM PC)');
  // the box screen from a Center: deposit, withdraw, release (asked)
  let b = cl(after); b.scene = 'world'; b.wmsg = null;
  b = Object.assign(b, { scene: 'box', box: { side: 'party', cur: 5, page: 0, note: null } });
  b = C.press(b, 'a').model;
  c.eq([b.run.roster.length, b.run.box.length], [P.MAX_ROSTER - 1, 2], 'F66: A on a party member puts it in the box');
  b = C.press(Object.assign(b, { box: { side: 'box', cur: 0, page: 0, note: null } }), 'select').model;
  c.ok(b.ask && b.ask.what === 'release' && b.ask.cur === 0, 'F66: SELECT on a boxed Pokemon asks RELEASE? (on NO)', J(b.ask));
  const kept = C.press(b, 'a').model; c.eq(kept.run.box.length, 2, 'F66: NO keeps it');
  const gone = C.press(C.press(b, 'down').model, 'a').model; c.eq(gone.run.box.length, 1, 'F66: YES releases it');
  const one = cl(m); one.run.roster = one.run.roster.slice(0, 1); Object.assign(one, { scene: 'box', box: { side: 'party', cur: 0, page: 0, note: null } });
  const o2 = C.press(one, 'a').model; c.eq([o2.run.roster.length, o2.box.note], [1, 'lastOne'], 'F66: the last party member cannot be boxed');
}

/* ---------------------------------------------------------------- F30 / F31: one selection rule; contrast of a cell's text */
{
  const m = newRun(); m.run.roster.push(newMember(pack, 16, 5), newMember(pack, 19, 5));
  const dp = cl(m); Object.assign(dp, { scene: 'deploy', pending: { kind: 'story', stage: 0, node: m.run.at }, deploy: [0], cur: 1 });
  const cells = C.view(dp).cells;
  c.eq(cells.map((x) => x.tag), [word('deployIn'), word('deployOut'), word('deployOut')], 'F30: DEPLOY states are words (IN / OUT)');
  const pt = cl(m); Object.assign(pt, { scene: 'party', party: { cur: 2, hold: 0 } });
  const pv = C.view(pt);
  c.eq([pv.header, pv.cells[0].tag, pv.cells[1].tag], [word('moveWhere'), word('swap'), undefined], 'F30: PARTY: a member picked for SWAP is tagged in words and the header asks MOVE TO WHERE?');
  // contrast: the ROM's dark text on the normal and the selected panel fills (WCAG relative luminance)
  const lum = (rgb) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const dark = G.kit.ui.TEXT ? G.kit.ui.TEXT.dark : [24, 24, 24];
  const fr = G.render(dp).rgba, GR = C.CGEOM.grid;
  const fillAt = (i) => { const x = GR.x + (i % GR.cols) * (GR.w + 4) + GR.w - 20, y = GR.y + ((i / GR.cols) | 0) * GR.pitch + 4, o = (y * 240 + x) * 4; return [fr[o], fr[o + 1], fr[o + 2]]; };
  const normal = fillAt(0), sel = fillAt(1);
  c.ok(ratio(dark, normal) >= 4.5, 'F31: the dark ROM text on a normal cell is >= 4.5:1 (' + ratio(dark, normal).toFixed(2) + ':1)', J([dark, normal]));
  c.ok(ratio(dark, sel) >= 4.5, 'F31: ... and on the selected cell (' + ratio(dark, sel).toFixed(2) + ':1)', J([dark, sel]));
}

/* ---------------------------------------------------------------- F37 / F105 / F69 / F142: the empty bag, the zone label, wild foes, the starters */
{
  const m = newRun(); m.run.bag = {};
  const bg = cl(m); bg.scene = 'bag'; bg.bagUi = { cur: 0, top: 0, mode: 'list', pick: 0, mcur: 0, note: null };
  let bv = null; try { bv = C.view(bg); } catch (_e) { bv = null; }
  c.ok(bv && bv.list && bv.list.empty === word('noItems'), 'F37: an empty bag says NO ITEMS', J(bv && bv.list && bv.list.empty));
  G.romProgress('uv', 0, 0);
  let z = C.press(C.init({ seed: 1 }), 'a').model;
  if (z.scene === 'zone') {
    const zv = C.view(z).zones;
    c.ok(zv.every((x) => x.ready || x.sub === word('zoneTap') || /^LOADING \d+%$/.test(x.sub)), 'F105: a zone still loading says CHOOSE TO LOAD or LOADING n%', J(zv.map((x) => x.sub)));
  }
  const dw = cl(m); Object.assign(dw, { scene: 'deploy', pending: { kind: 'wild', node: m.run.at, foes: [{ species: 16, level: 3 }, { species: 19, level: 4 }] }, deploy: [0], cur: 1 });
  const fv = C.view(dw).foes;
  c.eq(fv && fv.map((f) => [f.name, f.lv]), [[pack.species[16].label || pack.species[16].name, '{LV}3'], [pack.species[19].label || pack.species[19].name, '{LV}4']], 'F69: a wild DEPLOY names each wild Pokemon and its level');
  let st = C.init({ seed: 1 }); st = C.press(st, 'a').model; if (st.scene === 'zone') st = C.press(st, 'a').model; if (st.scene === 'fmode') st = C.press(st, 'a').model;
  const sv = C.view(st).starters;
  c.ok(sv.every((s) => s.types.length >= 1 && s.lv === '{LV}' + s.level), 'F142: each starter shows its ROM types and level', J(sv.map((s) => [s.types, s.lv])));
}

/* ---------------------------------------------------------------- F104 / F170: VERSUS: equal squads; the guest's seat token */
{
  const { createVersus } = await tmod('versus.js');
  const rental = { kind: 'rental', name: 'RENTAL', mons: [{ species: 6, moves: [] }, { species: 9, moves: [] }, { species: 3, moves: [] }] };
  const camp = { kind: 'campaign', name: 'CAMPAIGN', mons: [{ species: 155, moves: [] }, { species: 16, moves: [] }] };
  let seq = 4000;
  const mk = () => createVersus({ G, pages: [camp, rental], rng: () => (seq += 7919) >>> 0, romSha: 'x' });
  const sends = (fx) => (fx || []).filter((e) => e.type === 'send').map((e) => e.msg);
  const pump = (from, to, fx) => { for (const m of sends(fx)) pump(to, from, to.net({ k: 'msg', msg: cl(m) })); };
  const H = mk(), Gs = mk();
  H.press('a'); H.press('a'); H.press('start'); H.press('a');
  Gs.press('down'); Gs.press('a'); Gs.press('up'); Gs.press('right'); Gs.press('down'); Gs.press('a'); Gs.press('start');
  H.net({ k: 'room', code: 'ABCDE' });
  const hh = H.net({ k: 'up' }), gh = Gs.net({ k: 'up' });
  pump(Gs, H, gh); pump(H, Gs, hh);
  const hs = H.state();
  c.ok(hs.match && hs.match.teams[0].length === hs.match.teams[1].length, 'F104: the two squads are the same size', J(hs.match && hs.match.teams.map((t) => t.length)));
  c.ok(/^[0-9a-f]{16}$/.test(Gs.state().tok || ''), 'F170: the guest has a seat token', Gs.state().tok);
  c.eq(hs.match && hs.match.tok, Gs.state().tok, 'F170: the host keeps the guest\'s token with the match');
  // a stranger with the room code says hello mid-match with no / another token: refused, the seat is not taken
  const helloG = sends(Gs.net({ k: 'up' })).find((m) => m.k === 'hello');
  const stranger = H.net({ k: 'msg', msg: { ...cl(helloG), tok: 'ffffffffffffffff' } });
  const bad = sends(stranger).find((m) => m.k === 'bad');
  c.ok(bad && bad.why === 'seat' && bad.to === 'ffffffffffffffff', 'F170: a hello with another token is refused (bad: seat)', J(sends(stranger)));
  c.ok(!sends(stranger).some((m) => m.k === 'resume'), 'F170: ... and is sent no match');
  const back = H.net({ k: 'msg', msg: cl(helloG) });
  c.ok(sends(back).some((m) => m.k === 'resume'), 'F170: the real guest (its token) is resumed');
  c.eq(Gs.net({ k: 'msg', msg: bad }).length, 0, 'F170: the seated guest ignores a refusal addressed to another token');
  // unequal squads: the host side cuts both to the smaller
  const H2 = mk(); H2.press('a'); H2.press('a'); H2.press('start'); H2.press('a'); H2.net({ k: 'room', code: 'ZZZZZ' });
  const h2 = sends(H2.net({ k: 'up' })).find((m) => m.k === 'hello');
  const gT = cl(helloG.team), three = [gT[0], gT[0], gT[0]].map((x) => cl(x));
  H2.net({ k: 'msg', msg: { ...cl(helloG), team: three, tok: '0123456789abcdef' } });
  H2.net({ k: 'msg', msg: { t: h2.t, v: h2.v, k: 'seedb', b: 12345 } });
  const s2 = H2.state();
  c.ok(s2.match && s2.match.teams[0].length === 1 && s2.match.teams[1].length === 1, 'F104: a 1-member squad against a 3-member squad plays 1 v 1', J(s2.match && s2.match.teams.map((t) => t.length)));
  const ov = H2.view().overlay;
  c.eq(ov && ov.lines, [word('vsEven', { n: 1 }), word('vsEvenWhy', { a: 1, b: 3 })], 'F104: ... and the battle opens saying so (BOTH SIDES PLAY 1 / THE SQUADS WERE 1 AND 3), never a silent cut', J(ov));
  H2.press('a');
  c.eq(H2.view().overlay || null, null, 'F104: the first key closes the note (and is not eaten)');
  c.eq(hs.match && H.view().overlay ? H.view().overlay.lines[0] : null, null, 'F104: equal squads open with no note');
}

/* ---------------------------------------------------------------- the page: backups, EXPORT / IMPORT, a refused write, two tabs, the A-swallow */
async function browserPart(page) {
  const H = 'window.__tacticsHub';
  const boot = async (pg, url) => { await pg.navigate(url); const st = await pg.waitFor(`${H} && ${H}.state !== 'boot' && ${H}.state`, { timeoutMs: 120000 }); c.eq(st, 'ready', 'browser: the page boots to ready', await pg.eval(`${H}.error`)); await sleep(300); };
  const URL0 = BASE + '/pokemonTactics/?story=0&seed=3';
  await boot(page, URL0);
  await page.eval(`localStorage.clear()`);
  // F173: three refused saves in a row keep three backups (.bad, .bad.2, .bad.3), newest first
  for (const n of [1, 2, 3]) {
    await page.eval(`localStorage.setItem('tactics.campaign.v1', ${J(JSON.stringify({ kind: 'tactics.campaign', v: 5, broken: n }))})`);
    await boot(page, URL0);
  }
  const bk = await page.eval(`${H}.backups()`);
  c.eq(['tactics.campaign.v1.bad', 'tactics.campaign.v1.bad.2', 'tactics.campaign.v1.bad.3'].map((k) => bk[k] ? JSON.parse(bk[k]).broken : null), [3, 2, 1], 'F173: three refused saves are three backups, newest first', J(Object.keys(bk)));
  const note = await page.eval(`${H}.cview().msg`);
  c.eq(note, [word('badRun'), word('setAside')], 'F101: the title says THE SAVED RUN COULD NOT BE LOADED. / IT WAS KEPT ASIDE');
  await page.eval(`${H}.press('a')`);
  c.eq(await page.eval(`${H}.cview().msg || null`), null, 'F101: A dismisses the note');
  // a run on the world map: v1's NEW GAME opens the story (a chapter card, then the overworld), so store a run at Route 30 (a stage node, not a
  // walkable chapter) and CONTINUE to the map; SAVE from the node menu
  { const idx = story.stages.findIndex((s) => s.id === 'route30'), node = G.region.nodes[G.C.nodeOfStage(idx)].id;
    const run = { starter: 158, roster: [{ ...newMember(pack, 158, 10) }], cleared: idx, at: node, bag: {} };
    await page.eval(`localStorage.setItem('tactics.campaign.v1', ${J(encodeSave(run, null, 1))}); true`);
    await boot(page, URL0);
    await page.eval(`(() => { const h = ${H}; if (h.cview().msg) h.press('a'); h.press('a'); })()`); }
  c.eq(await page.eval(`${H}.campaign().scene`), 'world', 'browser: a stored run CONTINUEs to the map');
  await page.eval(`(() => { const h = ${H}; h.press('a'); for (let i = 0; i < 12 && h.cview().menu.rows[h.cview().menu.cursor].id !== 'save'; i++) h.press('down'); h.press('a'); })()`);
  c.eq(await page.eval(`${H}.cview().msg`), [word('saved')], 'F102: SAVE says SAVED once the write succeeded');
  c.ok((await page.eval(`${H}.persisted`)) !== undefined || (await page.eval(`!(navigator.storage && navigator.storage.persist)`)), 'F171: the page asked navigator.storage.persist() after the first save', await page.eval(`String(${H}.persisted)`));
  // F102: a refused write is said in the picture
  await page.eval(`(() => { window.__realSet = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/^tactics\\.campaign/.test(k)) throw new DOMException('full', 'QuotaExceededError'); return window.__realSet.call(this, k, v); }; })()`);
  await page.eval(`(() => { const h = ${H}; h.press('b'); h.press('a'); for (let i = 0; i < 12 && h.cview().menu.rows[h.cview().menu.cursor].id !== 'save'; i++) h.press('down'); h.press('a'); })()`);
  c.eq(await page.eval(`${H}.cview().msg`), [word('notSaved'), word('noStorage')], 'F102: a refused write says NOT SAVED / THIS BROWSER IS NOT KEEPING SAVES', await page.eval(`JSON.stringify(${H}.cview().msg)`));
  c.eq(await page.eval(`${H}.saveFailed`), true, 'F102: the hook records the failure');
  await page.eval(`Storage.prototype.setItem = window.__realSet`);
  await page.eval(`(() => { const h = ${H}; h.press('b'); h.press('a'); for (let i = 0; i < 12 && h.cview().menu.rows[h.cview().menu.cursor].id !== 'save'; i++) h.press('down'); h.press('a'); })()`);
  c.eq(await page.eval(`${H}.cview().msg`), [word('saved')], 'F102: once storage works again SAVE says SAVED');
  // F171: EXPORT -> wipe -> IMPORT gives the same run back
  const text = await page.eval(`${H}.exportText()`);
  const ex = JSON.parse(text);
  c.ok(ex.kind === 'tactics.backup' && ex.keys['tactics.campaign.v1'], 'F171: EXPORT SAVE writes every tactics.* save into one file', J(Object.keys(ex.keys)));
  await page.eval(`localStorage.removeItem('tactics.campaign.v1')`);
  c.eq(await page.eval(`${H}.importText('{"kind":"nope"}')`), false, 'F171: a file that is not a Tactics save is refused');
  c.eq(await page.eval(`${H}.importText(${J(text)})`), true, 'F171: IMPORT SAVE takes the exported file');
  c.eq(await page.eval(`localStorage.getItem('tactics.campaign.v1')`), ex.keys['tactics.campaign.v1'], 'F171: ... and the run is back, byte for byte');
  c.eq(await page.eval(`${H}.cview().title.menu.rows[0].id`), 'continue', 'F171: the title offers CONTINUE again');
  // F96: a second tab of the game takes the save; this one stops writing and says so; A here takes it back
  const tab2 = await page.openTab({ width: 390, height: 844, mobile: true });
  await boot(tab2, URL0);
  await sleep(300);
  c.eq(await page.eval(`${H}.campaign().scene`), 'away', 'F96: the first tab sees the second tab claim the game (scene away)');
  c.eq(await page.eval(`${H}.cview().msg`), [word('otherTab'), word('playHere')], 'F96: ... and says THIS GAME IS OPEN IN ANOTHER TAB.');
  const before = await page.eval(`localStorage.getItem('tactics.campaign.v1')`);
  await page.eval(`${H}.tick(700)`);
  c.eq(await page.eval(`localStorage.getItem('tactics.campaign.v1')`), before, 'F96: the tab that lost the game writes nothing');
  await page.eval(`${H}.press('a')`); await sleep(300);
  c.eq(await page.eval(`${H}.campaign().scene`), 'title', 'F96: A: PLAY HERE takes the game back (the title)');
  c.eq(await tab2.eval(`${H}.campaign().scene`), 'away', 'F96: ... and the other tab is the one that stops');
  try { await tab2.eval('window.close()'); } catch (_e) { /* closed */ }
  // F97: the A that ends a battle (here: RETREAT -> YES) is not also taken by the screen after it; a later A is. The test hook's press is never swallowed.
  await page.eval(`${H}.press('a')`);                                       // CONTINUE
  c.eq(await page.eval(`${H}.campaign().scene`), 'world', 'F97: CONTINUE -> the map');
  const nd = G.region.nodes[G.C.nodeOfStage(story.stages.findIndex((s) => s.id === 'route30'))];   // the stored run's next stage (Route 30: a stage node)
  await page.eval(`${H}.pointer({ kind: 'click', x: ${nd.cx}, y: ${nd.cy} })`);
  for (let i = 0; i < 60 && (await page.eval(`!!${H}.campaign().walk`)); i++) await page.eval(`${H}.tick(10)`);
  const res = await page.eval(`(() => {
    const h = ${H}; const out = {};
    if (!h.campaign().wmenu) h.press('a');
    h.press('a'); out.s1 = h.campaign().scene;                              // the stage row -> DEPLOY (the cursor on BEGIN)
    h.press('a'); out.s2 = h.campaign().scene;                              // BEGIN -> the battle
    for (let i = 0; i < 400 && (h.busy() || h.model().mode !== 'free'); i++) h.tick(1);
    for (let i = 0; i < 60 && !h.view().menu; i++) { h.press('start'); if (!h.view().menu) h.tick(10); }   // the phase banner can take START: retry
    const rows = h.view().menu.rows; let k = 0; while (h.view().menu.rows[h.view().menu.cursor].id !== 'gxRetreat' && k++ < 12) h.press('down');
    h.press('a'); h.press('up'); h.press('a'); out.s3 = h.campaign().scene; // RETREAT -> YES: back on the map
    const n0 = h.swallowed | 0; h.realPress('a'); out.sw = (h.swallowed | 0) - n0; out.menu = !!h.campaign().wmenu;
    return out;
  })()`);
  c.eq([res.s1, res.s2, res.s3, res.sw, res.menu], ['deploy', 'battle', 'world', 1, false], 'F97: a real A right after a battle ends is swallowed (the map menu does not open)', J(res));
  await sleep(400);
  await page.eval(`${H}.realPress('a')`);
  c.eq(await page.eval(`!!${H}.campaign().wmenu`), true, 'F97: an A after the swallow window is taken (the menu opens)');
}

if (process.env.TACTICS_BROWSER === '1') {
  const { withBrowser } = await import('./headless_cdp.mjs');
  let srv = null;
  try {
    srv = await startServer();
    await withBrowser({ port: CDP0, width: 390, height: 844, mobile: true, lock: false }, async (page) => { await page.setViewport(390, 844, { mobile: true, dpr: 2 }); await browserPart(page); });
  } catch (e) {
    c.ok(false, 'the browser part ran to the end', String(e && e.stack || e));
  } finally {
    if (srv) stopServer(srv);
    reapLeaks();
  }
}
c.finish();
