// tools/pokemonTactics_rule_audit_test.mjs -- the owner's asset rule, checked mechanically for pokemonTactics.
//
//   node tools/pokemonTactics_rule_audit_test.mjs
//
// The rule (the owner's words): "you are only allowed you use assets from the game and rom ... everything needs to be within this app". So:
//   FILES      every file under pokemonTactics/ is text of an allowed kind (.html .js .json .css .md); none is binary; none carries a base64 run, a data:
//              URL, a long numeric table (a pixel or tile dump), or an image / font / audio file; nothing references an image, font or audio file.
//   MANIFEST   stage.manifest.json carries only the whitelisted keys (ids, offsets, sizes, rectangles, species / level numbers and SHA-1 checks); no
//              string in it is a name or text (only the stage id).
//   DRAWING    the renderer draws only through ROM decoders: screen.js / frame.js / model.js / game.js / words.js never touch a canvas API, never
//              fetch, and never build an image from literals; only boot.js puts the finished frame on the canvas (putImageData).
//   WORDS      a whole game is played in Node (the scripted player) and EVERY string the renderer drew is one of: a ROM name (a species, a move, the
//              trainer), a line produced by the ROM's battle text (battle_text.js compose, recorded as it is called), a words.js ledger entry, or a
//              number / ROM glyph token ({LV} {PP} 12/36 ...). Every words.js key the run drew is a ledger key, and every ledger entry is in the
//              ROM font (ui.safeText leaves it unchanged).
//   TOOLS      the suites (tools/pokemonTactics_*.mjs) are text with no base64 run and no numeric table either, and NO file of the tree or the suites
//              holds a ROM battle line as a literal: every line the Node game composed is searched for in them (expected values are hashes or are
//              composed from the ROM at run time).
//   ROLES      every value the game handed battle_text.js compose for a placeholder (a name, a stat word, an adverb, a prefix) is itself the ROM's:
//              a ROM name, the output of a role-less ROM message (stat.atk, adv.sharply, pfx.foe.cap ...), a ROM prefix + a ROM name, or the
//              trainer's ROM class + name. So a composed line cannot smuggle a site-written word past the WORDS check.
//   ARENA      pokemonarena/ and lib/ are unchanged in this worktree (git diff is empty): Tactics imports them, it never edits them.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { makeCounter, readRom, tmod, tfile, root, J } from './pokemonTactics_lib.mjs';
import { makePlayer } from './pokemonTactics_play.mjs';

const c = makeCounter('pokemonTactics rule audit');
const DIR = tfile();

/* ---- FILES ---- */
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else files.push(p); } })(DIR);
files.push(path.join(root, 'pokemonTactics.html'));
const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
c.ok(files.length >= 15, 'the pokemonTactics tree was found', files.length);
for (const f of files) {
  const r = rel(f), buf = fs.readFileSync(f);
  c.ok(/\.(html|js|json|css|md)$/.test(f), 'allowed file kind: ' + r);
  let ctrl = 0; for (const b of buf) if (b === 0 || (b < 9) || (b > 13 && b < 32)) ctrl++;
  c.eq(ctrl, 0, 'text, not binary (no NUL / control bytes): ' + r);
  const s = buf.toString('utf8');
  const b64 = s.match(/[A-Za-z0-9+/]{120,}={0,2}/);
  c.ok(!b64, 'no base64 run of 120+ characters: ' + r, b64 && b64[0].slice(0, 40));
  c.ok(!/data:(image|font|audio|application\/octet)/i.test(s), 'no data: URL carrying an image / font / audio / binary: ' + r);
  c.ok(!/\.(png|gif|jpe?g|webp|bmp|svg|ico|ttf|otf|woff2?|wav|mp3|ogg)\b['"\s)]/i.test(s), 'no reference to an image / font / audio file: ' + r);
  const nums = s.match(/\[(\s*(0x[0-9a-fA-F]+|\d+)\s*,){64,}/);
  c.ok(!nums, 'no numeric table of 64+ entries (a pixel / tile dump): ' + r);
}

/* ---- TOOLS: the suites are text too ---- */
const toolFiles = fs.readdirSync(path.join(root, 'tools')).filter((n) => /^pokemonTactics_.*\.mjs$/.test(n)).map((n) => path.join(root, 'tools', n));
c.ok(toolFiles.length >= 7, 'the pokemonTactics suites were found', toolFiles.length);
for (const f of toolFiles) {
  const r = rel(f), buf = fs.readFileSync(f);
  let ctrl = 0; for (const b of buf) if (b === 0 || (b < 9) || (b > 13 && b < 32)) ctrl++;
  c.eq(ctrl, 0, 'text, not binary: ' + r);
  const s = buf.toString('utf8');
  c.ok(!/[A-Za-z0-9+/]{120,}={0,2}/.test(s), 'no base64 run of 120+ characters: ' + r);
  c.ok(!/\[(\s*(0x[0-9a-fA-F]+|\d+)\s*,){64,}/.test(s), 'no numeric table of 64+ entries: ' + r);
}

/* ---- MANIFEST ---- */
const manifest = JSON.parse(fs.readFileSync(tfile('stage.manifest.json'), 'utf8'));
const KEYS = ['.schema', '.stages', '.stages[].id', '.stages[].map', '.stages[].map.group', '.stages[].map.num', '.stages[].rect', '.stages[].rect.x', '.stages[].rect.y',
  '.stages[].rect.w', '.stages[].rect.h', '.stages[].trainer', '.stages[].foeObject', '.stages[].entryWarp', '.stages[].squad', '.stages[].squad[]', '.stages[].squad.species',
  '.stages[].squad.level', '.stages[].checks', '.stages[].checks.size', '.stages[].checks.layoutId', '.stages[].checks.blocksSha1', '.stages[].checks.trainerNameSha1',
  '.stages[].checks.classNameSha1', '.stages[].checks.partySize',
  '.stages[].team4', '.stages[].team4.squad', '.stages[].team4.foes', '.stages[].team4.foes[].trainer', '.stages[].team4.foes[].slot'];   // (quick4) species ids, a trainer id and a party slot
const seen = new Set(), strings = [];
(function walk(o, p) {
  if (Array.isArray(o)) { for (const x of o) walk(x, p.endsWith('[]') ? p : p + '[]'); return; }
  if (o && typeof o === 'object') { for (const k of Object.keys(o)) { const q = p.replace(/\[\]$/, '') === p ? p + '.' + k : p + '.' + k; seen.add(q.replace('.squad[].', '.squad.')); walk(o[k], q); } return; }
  if (typeof o === 'string') strings.push([p, o]);
})(manifest, '');
const extra = [...seen].filter((k) => KEYS.indexOf(k) < 0);
c.eq(extra, [], 'stage.manifest.json carries only whitelisted keys');
const badStrings = strings.filter(([p, s]) => !(p === '.stages[].id' || (/Sha1$/.test(p) && /^[0-9a-f]{40}$/.test(s))));
c.eq(badStrings, [], 'stage.manifest.json strings are only the stage id and SHA-1 hex checks (no names, no text)');

/* ---- STORY MANIFEST: numbers only (ids, offsets, rectangles, levels), the stage ids the only strings ---- */
const storyM = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
const SKEYS = ['.parts', '.parts[]',   // [story:parts] a zone's story parts: file names only (story_parts.js)
  '.schema', '.version', '.deploy', '.sectionNames', '.sectionNames.offset', '.sectionNames.first', '.sectionNames.stride', '.starters', '.starters.level',
  '.starters.species', '.starters.species[]', '.starters.showAt', '.starters.showAt[]', '.rival', '.rival.script', '.rival.script[]', '.rival.trainer', '.rival.trainer[]',
  '.rival.forStarter', '.rival.forStarter[]', '.rival.introAt', '.stages', '.stages[].id', '.stages[].map', '.stages[].map.group', '.stages[].map.num', '.stages[].rect',
  '.stages[].rect.x', '.stages[].rect.y', '.stages[].rect.w', '.stages[].rect.h', '.stages[].entryWarp', '.stages[].trainers', '.stages[].trainers[].id',
  '.stages[].trainers[].object', '.stages[].trainers[].coord', '.stages[].trainers[].script', '.stages[].trainers[].introAt',
  // the world map (world.js): ROM offsets / strides of the region map, its section table and the wild table; each node's id, kind, unlock count,
  // ROM maps (group, num), story stage ids, wild-table map, Center flag and its wild battle's field (a rect + two map cells). Numbers only, + ids.
  '.world', '.world.regionMap', '.world.regionMap.tiles', '.world.regionMap.tilemap', '.world.regionMap.palette', '.world.regionMap.colors', '.world.regionMap.palBase',
  '.world.regionMap.mapTiles', '.world.sections', '.world.sections.offset', '.world.sections.stride', '.world.wild', '.world.wild.offset', '.world.wild.stride',
  '.world.wild.max', '.world.wild.landSlots', '.world.wild.text' /* [ow-wild] the ROM line's address */, '.world.start', '.world.nodes', '.world.nodes[].id', '.world.nodes[].kind', '.world.nodes[].need', '.world.nodes[].maps',
  '.world.nodes[].maps[][]', '.world.nodes[].wild', '.world.nodes[].wild[]', '.world.nodes[].field', '.world.nodes[].field.map', '.world.nodes[].field.map.group',
  '.world.nodes[].field.map.num', '.world.nodes[].field.rect', '.world.nodes[].field.rect.x', '.world.nodes[].field.rect.y', '.world.nodes[].field.rect.w',
  '.world.nodes[].field.rect.h', '.world.nodes[].field.player', '.world.nodes[].field.player[]', '.world.nodes[].field.foe', '.world.nodes[].field.foe[]',
  '.world.nodes[].center', '.world.nodes[].stages', '.world.nodes[].stages[]',
  // (zones, schema 2) the zone ids and their order; per zone (the paths below are read with '.regions.<id>' taken out): a site starter flag, a stage's
  // entry cell and level band (site choices, RULES.md "Zones"), a stitched world picture (its kind, root map and maps: numbers only)
  '.order', '.order[]', '.regions', '.starters.source', '.stages[].entryCell', '.stages[].entryCell[]', '.stages[].levels', '.stages[].levels[]',
  '.world.picture', '.world.picture.kind', '.world.picture.root', '.world.picture.root[]', '.world.picture.maps', '.world.picture.maps[][]',
  // (zones on the second ROM, rom 'uv': Kanto from Ultra Violet) the ROM it reads, its own section-name table, the lab script's setvar offsets, the
  // rival meetings (an id -> three trainer ids, their trainerbattle offsets and an intro offset), a trainer's meeting id, a hidden flag (the old
  // SoulGold Kanto, kept for saves), FireRed's region map (a codec flag, offsets, palette banks), its section grid and a node's grid-cell box
  '.rom', '.hidden', '.starters.setvarAt', '.starters.setvarAt[]', '.rivals', '.rivals.<id>', '.rivals.<id>.trainer', '.rivals.<id>.trainer[]', '.rivals.<id>.script',
  '.rivals.<id>.script[]', '.rivals.<id>.introAt', '.stages[].trainers[].rival', '.world.regionMap.codec', '.world.regionMap.banks', '.world.sections.grid',
  '.world.sections.w', '.world.sections.h', '.world.sections.layers', '.world.sections.none', '.world.sections.ox', '.world.sections.oy', '.world.nodes[].gridBox',
  '.world.nodes[].gridBox[]',
  // [genre:stage] the tactics-genre fields (genre_stage.js): an objective (a kind word + numbers), a turn limit, a foe cap, extra wild count, a trainer's AI tag word
  '.stages[].objective', '.stages[].objective.kind', '.stages[].objective.trainer', '.stages[].objective.turns', '.stages[].objective.cell', '.stages[].objective.cell[]',
  '.stages[].turnLimit', '.stages[].foeCap', '.stages[].extraWild', '.stages[].storyTrainers', '.stages[].storyTrainers[]' /* (integrated) trainer ids that hand off to the stage (story_mode.js) */, '.stages[].trainers[].ai',
  // [story] a zone's beat file (its file name: story.beats.<zone>.json; the beats are ids, map numbers and ROM var / flag numbers, checked below)
  '.beats',
  // [story] the other ROM trainer ids that are the same stage's trainer (the Johto friend: 867 or 866 by the player's gender) -- numbers only
  '.stages[].trainers[].also', '.stages[].trainers[].also[]',
  // [mapx:stage] Track C (mapx_stage.js): fog sight (a number), reinforcement waves (turn, ROM warp index or map cell, a wild count or a trainer index)
  '.stages[].fog', '.stages[].fog.sight', '.stages[].reinforce', '.stages[].reinforce[]', '.stages[].reinforce[].turn', '.stages[].reinforce[].warp', '.stages[].reinforce[].at',
  '.stages[].reinforce[].at[]', '.stages[].reinforce[].wild', '.stages[].reinforce[].trainer',
  // [story:parts] a zone's story parts (story.part.<name>.json, story_parts.js) and a stage's open floor (field.js: rectangles of map cells)
  '.parts', '.parts[]', '.stages[].open', '.stages[].open[][]',
  // [story:johto-rockets] a stage trainer's other ROM trainer ids for the same battle (Pryce per badge count, the friend as Gold or Crystal: numbers)
  '.stages[].trainers[].alias', '.stages[].trainers[].alias[]',
  // [story:k3] a stage's opened doors (stage_doors.js: ROM script file offsets, numbers only) and a SIDE stage (`side: true`, campaign.js sideStage)
  '.stages[].doors', '.stages[].doors[]', '.stages[].side'];
const zoneIds = storyM.schema === 2 ? Object.keys(storyM.regions) : [];
const unzone0 = (p) => { const m = /^\.regions\.([a-z0-9-]+)(\..*)?$/.exec(p); return m && zoneIds.includes(m[1]) ? (m[2] || '.regions') : p; };
const unzone = (p) => unzone0(p).replace(/^\.rivals\.[a-z0-9-]+/, '.rivals.<id>');
const sSeen = new Set(), sStrings = [];
(function walk(o, p) {
  if (Array.isArray(o)) { if (!o.length || typeof o[0] !== 'object') sSeen.add(unzone(p) + '[]'); for (const x of o) walk(x, p + '[]'); return; }
  if (o && typeof o === 'object') { for (const k of Object.keys(o)) { sSeen.add(unzone(p + '.' + k)); walk(o[k], p + '.' + k); } return; }
  if (typeof o === 'string') sStrings.push([unzone(p), o]);
})(storyM, '');
// [story:parts] begin -- the manifest as the page builds it (every zone's parts applied, story_parts.js): the same key whitelist holds for it
{
  const { applyStoryParts } = await tmod('story_parts.js');
  const pz = {}, bfz = {};
  for (const [z, r] of Object.entries(storyM.regions || {})) {
    if (typeof r.beats === 'string') bfz[z] = JSON.parse(fs.readFileSync(tfile(r.beats), 'utf8'));
    pz[z] = (r.parts || []).map((f) => JSON.parse(fs.readFileSync(tfile(f), 'utf8')));
  }
  const ap = applyStoryParts(storyM, bfz, pz);
  c.eq(ap.errors, [], 'every story part named in story.manifest.json applies on top of its zone\'s story');
  (function walk(o, p) {
    if (Array.isArray(o)) { if (!o.length || typeof o[0] !== 'object') sSeen.add(unzone(p) + '[]'); for (const x of o) walk(x, p + '[]'); return; }
    if (o && typeof o === 'object') { for (const k of Object.keys(o)) { sSeen.add(unzone(p + '.' + k)); walk(o[k], p + '.' + k); } return; }
    if (typeof o === 'string') sStrings.push([unzone(p), o]);
  })(ap.storyManifest, '');
}
// [story:parts] end
c.eq([...sSeen].filter((k) => SKEYS.indexOf(k) < 0), [], 'story.manifest.json carries only whitelisted keys');
const SIDS = ['.stages[].id', '.world.start', '.world.nodes[].id', '.world.nodes[].stages[]', '.order[]', '.stages[].trainers[].rival'];
const SENUM = { '.world.nodes[].kind': ['town', 'route', 'dungeon'], '.starters.source': ['site'], '.world.picture.kind': ['stitched'], '.rom': ['uv'], '.world.regionMap.codec': ['frlg'],
  '.stages[].objective.kind': ['rout', 'boss', 'seize', 'defend', 'survive'], '.stages[].trainers[].ai': ['charge', 'hold', 'zone', 'guard', 'boss'] };   // [genre:stage]
// a trainer's rival meeting names one of its zone's meetings
for (const id of zoneIds) for (const st of storyM.regions[id].stages || []) for (const t of st.trainers) if (t.rival !== undefined) c.ok(!!(storyM.regions[id].rivals && storyM.regions[id].rivals[t.rival]), 'zone ' + id + ' stage ' + st.id + ': rival meeting ' + t.rival + ' exists');
const SFILE = { '.beats': /^story\.beats\.[a-z0-9-]+\.json$/, '.parts[]': /^story\.part\.[a-z0-9-]+(\.[a-z0-9-]+)?\.json$/ };   // [story:parts] a part file's name (story_parts.js PART_FILE)   // [story] a beat file's name, nothing else
c.eq(sStrings.filter(([p, v]) => !(SIDS.includes(p) || (SENUM[p] && SENUM[p].includes(v)) || (SFILE[p] && SFILE[p].test(v)))), [], 'story.manifest.json strings are only ids (zone / stage / node ids, a node kind, the site-starter and stitched-picture flags, an objective kind and an AI tag): no names, no story text, no parties');
const zonesM = storyM.schema === 2 ? storyM.order.map((id) => storyM.regions[id]) : [storyM];
c.ok(zonesM.every((Z) => Z.world.nodes.every((n) => (n.stages || []).every((id) => Z.stages.some((x) => x.id === id))) && Z.world.nodes.some((n) => n.id === Z.world.start)), 'every id a zone\'s world names is a stage / node id of that zone');
c.ok(storyM.schema !== 2 || (storyM.order.every((id) => !!storyM.regions[id]) && Object.keys(storyM.regions).every((id) => storyM.order.includes(id))), 'the zone order names every zone exactly');

/* ---- DRAWING ---- */
const src = (n) => fs.readFileSync(tfile('js', n), 'utf8');
for (const n of ['screen.js', 'frame.js', 'model.js', 'game.js', 'words.js', 'camera.js', 'campaign.js', 'campaign_screen.js', 'campaign_game.js', 'story.js', 'progress.js', 'world.js', 'field.js', 'units.js']) {
  const s = src(n);
  c.ok(!/getContext|fillRect|strokeRect|fillText|drawImage|createImageData|new ImageData|OffscreenCanvas|document\.|\bfetch\(/.test(s), 'no canvas API, DOM or fetch in ' + n);
}
const boot = src('boot.js');
c.ok(/putImageData/.test(boot) && !/fillRect|fillText|drawImage|strokeRect/.test(boot), 'boot.js only puts the finished frame on the canvas (putImageData), it draws nothing itself');
const fetched = [...boot.matchAll(/json\(new URL\('([^']+)'/g)].map((m) => m[1]);
c.eq(fetched, ['../stage.manifest.json', '../story.manifest.json', '../../pokemonarena/text_manifest.json', '../', '../'], 'boot.js fetches only the stage manifest, the story manifest, the Arena text manifest (the ROM through romfetch.js), the beat files the story manifest names (\'../\' + regions[z].beats) and its story parts (\'../\' + regions[z].parts[], story_parts.js PART_FILE)');
c.ok(/filter\(\(f\) => PART_FILE\.test\(f\)\)/.test(boot), 'boot.js fetches a story part only when its name is a part file\'s (PART_FILE)');
c.ok(/json\(new URL\('\.\.\/' \+ f, import\.meta\.url\)\)/.test(boot) && /Array\.isArray\(r\.parts\)/.test(boot) && /filter\(\(f\) => typeof f === 'string'\)/.test(boot), 'boot.js builds a story part\'s URL only from story.manifest.json regions[z].parts[] (file names the MANIFEST check holds to story.part.<name>.json)');   // [story:parts]
c.ok(/json\(new URL\('\.\.\/' \+ r\.beats, import\.meta\.url\)\)/.test(boot) && /typeof r\.beats === 'string'/.test(boot), 'boot.js builds a beat file\'s URL only from story.manifest.json regions[z].beats (a file name the MANIFEST check holds to story.beats.<zone>.json)');
// [story] every beat file in the tree: ids, map numbers, ROM var / flag numbers and coordinates only -- no ROM text, no names, no pixels
for (const fn of fs.readdirSync(DIR).filter((f) => /^story\.(beats|part)\..+\.json$/.test(f))) {   // [story:parts] a part file too
  const bf = JSON.parse(fs.readFileSync(path.join(DIR, fn), 'utf8')), bad = [];
  (function walk(o, p) {
    if (Array.isArray(o)) { o.forEach((x) => walk(x, p + '[]')); return; }
    if (o && typeof o === 'object') { for (const k of Object.keys(o)) walk(o[k], p + '.' + k); return; }
    if (typeof o === 'string' && !/^[a-z0-9][a-z0-9.-]*$/.test(o) && !(/\.op$/.test(p) && ['==', '!=', '>=', '<=', '>', '<'].includes(o)) && !(p === '.chapters[].requires[]' && o === '@prev')) bad.push([p, o]);   // an id / a zone / an engine / a rom tag / a dir (lower-case ids), or a condition's comparison, or a part's '@prev' (story_parts.js: the chapter before the part)
  })(bf, '');
  c.eq(bad, [], fn + ': every string is a lower-case id (no text, no names)');
}

/* ---- WORDS: a whole game in Node, every drawn string accounted for ---- */
const rom = readRom();
const textManifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const { buildGame } = await tmod('game.js');
const { WORDS, isLedgerText, fallbacks, resetFallbacks } = await tmod('words.js');
resetFallbacks();
const g = buildGame({ rom, manifest, textManifest });
const composed = [], plain = new Set(), roleValues = new Set();
const realMsg = g.env.msg;
g.env.msg = (key, roles) => {
  const out = realMsg(key, roles); composed.push(out);
  const vals = Object.values(roles || {}).filter((v) => typeof v === 'string');
  if (!vals.length) plain.add(out); else for (const v of vals) roleValues.add(v);
  return out;
};
const T = g.tactics, p = makePlayer(g);
for (const seed of [1, 5]) {
  let m = T.init(seed);
  g.screen.render(T.view(m));
  for (let i = 0; i < 300000; i++) {
    const k = p.next(m); if (k === null) break;
    m = k === 'tick' ? T.tick(m).model : T.press(m, k).model;
    if (k !== 'tick' || (i & 3) === 0) g.screen.render(T.view(m));
  }
  g.screen.render(T.view(m));
  c.ok(m.scene === 'result', 'Node game on seed ' + seed + ' reached the result', m.scene);
}
const said = [...new Set(g.screen.said())];
const romNames = new Set();
for (const sp of g.pack.species) if (sp && sp.name) romNames.add(sp.name);
for (const mv of g.pack.moves) if (mv && mv.name) romNames.add(mv.name);
for (const it of g.pack.items) if (it && it.name) romNames.add(it.name);          // (items track) ROM item names (held items, drops)
romNames.add(g.trainer.name); romNames.add(g.trainer.className);
const flat = composed.map((s) => s.replace(/\\p|\n/g, ' ').replace(/\s+/g, ' '));
const fromText = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 0 && flat.some((f) => f.indexOf(t) >= 0); };
const token = (s) => /^[\s0-9/%\-x+.]*(\{(LV|PP|CURSOR)\}[0-9]*)?[\s0-9/%\-x+.]*$/.test(s) || /^\{(LV|PP|CURSOR)\}\d*$/.test(s);
// (tfix-4) a message types itself in letter by letter (RULES.md 'Text'), so the start of a ledger line is drawn on its way to the whole line
const typedLedger = (s) => { const t = s.trim(); return t.length > 0 && Object.values(WORDS).some((w) => typeof w === 'string' && w.length > t.length && w.startsWith(t)); };
const unaccounted = said.filter((s) => !(romNames.has(s) || fromText(s) || isLedgerText(s) || typedLedger(s) || token(s)));
for (const fake of ['SUPER ATTACK', 'Fire Blast!!', 'TURN X', 'Victory']) c.ok(!(romNames.has(fake) || fromText(fake) || isLedgerText(fake) || token(fake)), 'control: an invented string is NOT accounted for: ' + fake);
c.ok(said.length > 30, 'the run drew a meaningful number of distinct strings', said.length);
c.eq(unaccounted, [], 'every drawn string is a ROM name, a ROM battle-text line, a words.js ledger entry or a number / glyph token');
const usedWords = fallbacks();
c.ok(usedWords.length > 5 && usedWords.every((k) => Object.prototype.hasOwnProperty.call(WORDS, k)), 'every words.js key drawn is in the ledger', J(usedWords));
// ({K} is a bound key's label, words.js KEY_LABEL: A-Z, 0-9 and a space -- every one of them is checked to be in the ROM font below)
const fillHoles = (s) => String(s).replace(/\{[a-z]\}/g, '1').replace(/\{K\}/g, 'P');
for (const [k, s] of Object.entries(WORDS)) c.eq(g.ui.safeText(fillHoles(s)), fillHoles(s), 'ledger entry is in the ROM font: ' + k);
{ const keyChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 '; c.eq(g.ui.safeText(keyChars), keyChars, 'a key label ({K}: A-Z, 0-9, space) is in the ROM font'); }
c.ok(composed.length > 10, 'ROM battle text was composed during the run', composed.length);

/* ---- ROLES ---- */
const lowerFirst = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
const roleOk = (v) => v === '' || romNames.has(v) || plain.has(v) || v === g.trainer.className + ' ' + g.trainer.name
  || [...plain].some((p) => p.length > 0 && [p, lowerFirst(p)].some((q) => v.startsWith(q) && romNames.has(v.slice(q.length))));
const badRoles = [...roleValues].filter((v) => !roleOk(v));
c.ok(roleValues.size >= 3, 'the run handed compose role values (names, prefixes)', J([...roleValues].length));
c.eq(badRoles, [], 'every role value handed to compose is the ROM\'s (a ROM name, a role-less ROM line, a ROM prefix + name, the ROM trainer)');
for (const fake of ['SUPER ATTACK', 'Attack!!', 'The enemy Pidgey']) c.ok(!roleOk(fake), 'control: an invented role value is NOT accepted: ' + fake);

/* ---- TOOLS + TREE: no ROM battle line written as a literal ---- */
const lines = new Set(), fragments = new Set([...plain].filter((p) => p !== p.trim()).map((p) => p.trim()));          // (a prefix such as the foe's, written before a name, is a fragment, not a line)
for (const t of composed) for (const piece of t.split(/\\p|\n/)) { const x = piece.replace(/\s+/g, ' ').trim(); if (x.length >= 12 && !fragments.has(x)) lines.add(x); }
const literalHits = [];
for (const f of [...files, ...toolFiles]) { const s = fs.readFileSync(f, 'utf8'); for (const ln of lines) if (s.includes(ln)) literalHits.push(rel(f) + ': ' + ln); }
c.ok(lines.size > 5, 'the run composed ROM lines to search for', lines.size);
c.eq(literalHits, [], 'no file of the tree or the suites holds a ROM battle line as a literal');

/* ---- ARENA untouched ---- */
const diff = spawnSync('git', ['status', '--porcelain', '--', 'pokemonarena', 'lib'], { cwd: root, encoding: 'utf8' });
c.eq(diff.status, 0, 'git status ran');
c.eq(diff.stdout.trim(), '', 'pokemonarena/ and lib/ are unchanged (git status --porcelain is empty)');

c.finish();
