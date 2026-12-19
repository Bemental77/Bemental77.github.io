// tools/pokemonTactics_debug_replay.mjs -- REPLAY THE BATTLE OF A DEBUG REPORT in Node (the file the page's "Debug report" button saves:
// pokemonTactics/js/debug_report.js, debug_ui.js). It rebuilds the game the way the page does (campaign_game.js on the same ROMs, the same manifests
// and story beats), puts the battle back exactly as a save would (the campaign: the run + the battle record through progress.js encodeSave /
// decodeSave and CONTINUE; the quick battle: game.replay of its seed + commands) and checks that the replayed battle IS the one in the report:
// the sim hash, the command count, the turn / phase, and every unit (species, HP, cell, alive) against the report's scene.
//
//   node tools/pokemonTactics_debug_replay.mjs <report.json>              a summary; exit 0 = reproduced, 1 = not, 2 = no battle in the report / unusable
//   node tools/pokemonTactics_debug_replay.mjs <report.json> --json       the result as JSON
//   node tools/pokemonTactics_debug_replay.mjs <report.json> --upto N     also: the state after the first N commands (step toward a fault)
//
//   import { replayReport, buildPageGame } from './pokemonTactics_debug_replay.mjs';
//   const r = replayReport(report, { G });   // -> { ok, mode, checks: [{ name, ok, got, want }], warnings, state, ... }
//
// The ROMs: TACTICS_ROM (SoulGold, default gba/gbaWasm/roms/Pokemon SoulGold (v1.1.1).gba) and TACTICS_UV (Ultra Violet, needed for a Kanto run).
// TEST / DEVELOPER TOOL: reads the report, writes nothing.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const ROM = process.env.TACTICS_ROM || path.join(root, 'gba', 'gbaWasm', 'roms', 'Pokemon SoulGold (v1.1.1).gba');
const UV = process.env.TACTICS_UV || path.join(root, 'gba', 'gbaWasm', 'roms', 'pokemonUltraViolet.gba');
const tmod = (n) => import(pathToFileURL(path.join(root, 'pokemonTactics', 'js', n)).href);
const rd = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const u8 = (b) => new Uint8Array(b.buffer, b.byteOffset, b.length);
const J = (x) => JSON.stringify(x);

const { buildCampaignGame } = await tmod('campaign_game.js');
const { encodeSave, decodeSave } = await tmod('progress.js');
const { GAME_VERSION } = await tmod('version.js');
const { RULES_VERSION, RULE_FEATURES } = await tmod('sim.js');
const { REPORT_KIND, missingFields } = await tmod('debug_report.js');

/** The game as the page builds it (boot.js start): the stage + story manifests, the Arena's text manifest, every zone's story beats (none when the
 *  page ran with ?story=0: the report's game.story), and Ultra Violet when its file is here. -> { G, sha256: { soulgold, uv } } */
export function buildPageGame({ rom = ROM, uv = UV, story = true } = {}) {
  const romB = fs.readFileSync(rom);
  const uvB = uv && fs.existsSync(uv) ? fs.readFileSync(uv) : null;
  const storyManifest = rd('pokemonTactics/story.manifest.json');
  const beatFiles = {};
  if (story) for (const [z, r] of Object.entries(storyManifest.regions || {})) if (r && typeof r.beats === 'string') { try { beatFiles[z] = rd('pokemonTactics/' + r.beats); } catch (_e) { /* the page goes on without it too */ } }
  const G = buildCampaignGame({ rom: u8(romB), manifest: rd('pokemonTactics/stage.manifest.json'), storyManifest, textManifest: rd('pokemonarena/text_manifest.json'), beatFiles, ...(uvB ? { uv: u8(uvB) } : {}) });
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  return { G, sha256: { soulgold: sha(romB), uv: uvB ? sha(uvB) : null } };
}

const unitKey = (u) => ({ id: u.id, side: u.side, species: u.species, hp: u.hp, cell: u.cell, alive: !!u.alive });

/** Replay a parsed report's battle. opts: { G, sha256, upto } (G from buildPageGame). */
export function replayReport(report, { G, sha256 = null, upto = null } = {}) {
  const out = { ok: false, mode: null, checks: [], warnings: [], error: null, state: null, upto: null };
  const check = (name, got, want) => { const ok = J(got) === J(want); out.checks.push({ name, ok, got, want }); return ok; };
  if (!report || report.kind !== REPORT_KIND) { out.error = 'not a Pokemon Tactics debug report (kind ' + J(report && report.kind) + ')'; return out; }
  const miss = missingFields(report);
  if (miss.length) out.warnings.push('the report lacks ' + miss.join(', '));
  const g = report.game || {};
  if (g.version !== GAME_VERSION) out.warnings.push('the report is from v' + g.version + '; this tree is v' + GAME_VERSION);
  if (g.rulesVersion !== RULES_VERSION) out.warnings.push('rules version ' + g.rulesVersion + ' in the report, ' + RULES_VERSION + ' here');
  if (Array.isArray(g.features) && J(g.features.slice().sort()) !== J(RULE_FEATURES.slice().sort())) out.warnings.push('rule features ' + J(g.features) + ' in the report, ' + J(RULE_FEATURES) + ' here');
  if (sha256 && report.rom && report.rom.soulgold && report.rom.soulgold.sha256 && report.rom.soulgold.sha256 !== sha256.soulgold) out.warnings.push('the report\'s SoulGold SHA-256 differs from this ROM\'s');
  const b = report.battle;
  if (!b || !b.mode) { out.error = 'the report holds no battle (scene ' + J(report.scene && report.scene.campaign ? report.scene.campaign.scene : null) + ')'; return out; }
  out.mode = b.mode;
  const commands = Array.isArray(b.commands) ? b.commands : [];
  const C = G.C;
  let game = null, model = null;
  if (b.mode === 'quick') {
    game = b.record && b.record.roster === 'r15' ? G.quickFor(b.record.seed >>> 0) : b.record && b.record.team === 4 ? G.quick : G.quickOld();   // (quick4) a record without team: the 3-a-side battle; (quickr) with roster: the random one of its seed
    const feat = Array.isArray(b.feat) ? b.feat : RULE_FEATURES;
    const r = game.replay(b.seed >>> 0, commands, feat);
    out.state = r.state; out.hash = r.hash;
    // the stage model as the page holds it: the quick battle's own resume (C.init's quick record -> RESUME QUICK BATTLE)
    try {
      let c = C.init({ seed: b.seed >>> 0, quick: b.record || { v: 1, seed: b.seed >>> 0, commands } });
      const rows = C.titleRows(c); const qi = rows.findIndex((x) => x.id === 'quick');
      for (let i = 0; i < 12 && rows[c.cur] && rows[c.cur].id !== 'quick'; i++) c = C.press(c, 'down').model;
      if (qi >= 0) { c = C.press(c, 'a').model; const st = C.stage(c); if (st) model = st.model; }
    } catch (e) { out.warnings.push('the quick battle did not resume through the title: ' + String(e && e.message)); }
  } else {
    if (!b.record || !b.run) { out.error = 'the campaign battle has no record / run to rebuild it from'; return out; }
    const z = b.run.region || null;
    if (z && !G.regions[z]) { out.error = 'the run is in zone ' + z + ', which did not load here (its ROM: ' + (G.romFor(z) || '?') + ')'; return out; }
    const text = encodeSave(b.run, b.record, report.atMs || 0);
    const saved = decodeSave(G.packFor(z), text, G.story.stages.length, G.saveWorld);
    if (!saved) { out.error = 'the battle record does not decode as a save of this build (progress.js decodeSave)'; return out; }
    if (!saved.battle) { out.error = 'this build drops the battle (' + (saved.dropped || 'no battle') + '): the stage changed since the report'; return out; }
    let c = C.init({ seed: (report.scene && report.scene.campaign && report.scene.campaign.seed) >>> 0, saved });
    if (b.me && b.me.name) c = C.setMe(c, { name: b.me.name }, null);
    const rows = C.titleRows(c);
    for (let i = 0; i < 12 && rows[c.cur] && rows[c.cur].id !== 'continue'; i++) c = C.press(c, 'down').model;
    const r = C.press(c, 'a');
    c = r.model;
    if (r.effects.some((e) => e.type === 'battleDropped')) { out.error = 'CONTINUE dropped the battle (it no longer replays on this build)'; return out; }
    const st = C.stage(c);
    if (!st) { out.error = 'CONTINUE did not put a battle on the stage (scene ' + c.scene + ')'; return out; }
    game = st.game; model = st.model;
    out.state = model.sim; out.hash = game.tactics.hash(model);
    out.campaign = { scene: c.scene, stage: c.battle ? c.battle.stage : null, stageId: c.battle ? c.battle.stageId || null : null, kind: c.battle ? c.battle.kind : null };
  }
  const T = game.tactics;
  check('sim hash (the live battle\'s, battle.simHash)', model ? T.hash(model) : out.hash, b.simHash);
  if (b.replayHash) check('sim.replay hash (battle.replayHash)', game.replay(b.seed >>> 0, commands, Array.isArray(b.feat) ? b.feat : RULE_FEATURES).hash, b.replayHash);
  if (model) check('command count', T.commands(model).length, commands.length);
  const s = model ? model.sim : out.state;
  check('turn / phase', [s.turn, s.phase], [b.turn, b.phase]);
  const seen = report.scene && report.scene.stage && report.scene.stage.sim ? report.scene.stage.sim.units : null;
  if (seen) check('every unit (id, side, species, HP, cell, alive) as the report saw it', s.units.map(unitKey), seen.map(unitKey));
  out.ok = out.checks.length > 0 && out.checks.every((x) => x.ok);
  out.summary = { seed: b.seed >>> 0, commands: commands.length, turn: s.turn, phase: s.phase, over: s.over || null, units: s.units.map((u) => [u.id, u.side, u.species, u.hp + '/' + u.maxHp, u.cell, u.alive ? 'up' : 'down']) };
  if (Number.isInteger(upto) && upto >= 0) {
    const part = game.replay(b.seed >>> 0, commands.slice(0, upto), Array.isArray(b.feat) ? b.feat : RULE_FEATURES);
    out.upto = { n: Math.min(upto, commands.length), hash: part.hash, turn: part.state.turn, phase: part.state.phase, next: commands[upto] || null,
      units: part.state.units.map((u) => [u.id, u.side, u.species, u.hp + '/' + u.maxHp, u.cell, u.alive ? 'up' : 'down']) };
  }
  return out;
}

async function cli() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
  const asJson = args.includes('--json');
  const ui = args.indexOf('--upto'), upto = ui >= 0 ? Number(args[ui + 1]) : null;
  if (!file) { console.log('usage: node tools/pokemonTactics_debug_replay.mjs <report.json> [--json] [--upto N]'); process.exitCode = 2; return; }
  let report;
  try { report = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log('cannot read ' + file + ': ' + e.message); process.exitCode = 2; return; }
  const { G, sha256 } = buildPageGame({ story: !(report.game && report.game.story === false) });   // the page's ?story=0 built no story either
  const r = replayReport(report, { G, sha256, upto: Number.isInteger(upto) ? upto : null });
  if (asJson) console.log(J({ ...r, state: undefined }));
  else {
    console.log('report: ' + path.basename(file) + '  v' + (report.game && report.game.version) + '  at ' + report.at + '  battle: ' + (r.mode || 'none'));
    for (const w of r.warnings) console.log('  warning: ' + w);
    if (r.error) console.log('  ' + r.error);
    for (const x of r.checks) console.log('  ' + (x.ok ? 'same' : 'DIFFERS') + '  ' + x.name + (x.ok ? '' : '\n      replay: ' + J(x.got).slice(0, 600) + '\n      report: ' + J(x.want).slice(0, 600)));
    if (r.summary) console.log('  replayed ' + r.summary.commands + ' commands: turn ' + r.summary.turn + ' ' + r.summary.phase + (r.summary.over ? ' over ' + r.summary.over : '') + '\n  units ' + J(r.summary.units));
    if (r.upto) console.log('  after the first ' + r.upto.n + ' commands: turn ' + r.upto.turn + ' ' + r.upto.phase + ' hash ' + r.upto.hash + '; next command ' + J(r.upto.next) + '\n  units ' + J(r.upto.units));
    console.log(r.ok ? 'REPRODUCED' : r.error ? 'NOT REPLAYED' : 'NOT REPRODUCED');
  }
  process.exitCode = r.ok ? 0 : r.error ? 2 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli();
