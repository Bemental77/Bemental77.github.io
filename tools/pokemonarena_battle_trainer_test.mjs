#!/usr/bin/env node
// POKEMONARENA BATTLE TRAINER TEST -- the battle page shows the TRAINER (INAPP.md "TRAINER", decision 3; "BATTLE: as built" there): the player's NAME and BACK figure from the profile that fights, and
// an online opponent's FRONT figure. No browser; the real ROM.
//
//   A  THE PAGE'S CHOICES   battle_boot.js trainerShown(profile, backs) (the name fallback, the back mapping), battleEnvOf(profile) (profile schema 7: the battle background) and
//                           foeTrainerFor(rom, fig) (the foe-figure choice); trainer_figures.js backChoices(rom):
//                           59 back figures on this ROM (the table's 8 pictures, each followed by its palette variants), every index once.
//   V  THE BACK FIGURES     trainer_figures.js backFigure / backFigurePicture / backLabel (INAPP.md "BACKS: as built"): back 0..7 are exactly the table's pictures as before; every variant is its
//                           picture's frames in the palette of the ROM table entry it names; the variant rule re-derived from the ROM gives BACK_VARIANTS exactly; the labels; out-of-range.
//   B  THE ROM DRAWS IT     the ROM's own trainer intro (move_anim.js / battle_sys.js, the real engine) with every back figure backChoices gives: the player's back picture is its frames PIXEL-EXACT
//                           (every opaque pixel, in ITS palette: a variant's is the ROM palette it names) where the two genders stand, no other back figure is, and nothing else of the picture
//                           differs from figure 0; during the throw every frame of the picture is drawn in that palette and a variant's picture never in its own; 'M' / 'F' are 0 / 1; an index
//                           outside the figures is written as 0; the battle-state cache keeps a variant apart from its picture. (The measurement behind backChoices: INAPP.md.)
//   C  THE NAME IN THE BATTLE  a battle played to its result with a 10-letter name of the widest ROM-font letters: the sentence that names the player ("<mon> went back to <name>!") wraps inside the
//                           message box, the result screen's label and every recap cell that holds it are set without a cut and inside the window; no name = 'You' as before.
//   E  THE BACKGROUND HOLDS (review findings L1 / L2, both passes)  the ROM's GetBattleEnvironment answers a Leader foe with record 12, a Champion with 19 and, in a run with no trainer, a
//                           Groudon foe with 33, whatever the environment: battle_sys.js fixedEnvironmentWords makes the function answer the held record at once (E0); the ROM's own opening /
//                           send-out / recall then draw BG3 frame for frame as for a foe of another class (E1); the ROM's choice stays when nothing is held, and a run held AT the ROM's own record is
//                           the ROM's own run, every layer (E2); the cache keeps the two apart (E3); a Groudon foe's runs draw the held record (E8); anim_sys.js trainerEnvironment answers what the
//                           ROM's function answers for every trainer id (E9); battle_boot.js battleBackground (E4); THE PAGE'S OWN STATEMENTS (cut out of battle_boot.js and evaluated: pageScene)
//                           build a CPU battle that, with the chosen background or none chosen ("THE BATTLE CHOOSES": a Leader's 12, a Champion's 19), shows ONE background in every frame of every
//                           system run and between them, from the opening to the foe's first send-out, a Groudon's hits included (E5), and two pages of one online battle, one figure a Leader /
//                           Champion picture, that show the seed's background the whole way, the openings frame for frame (E6); the overlay itself, every read size (anim_ram.js romWords, E7).
//   D  MUTANTS              one-snippet defects of battle_boot.js / trainer_figures.js / battle_sys.js / anim_ram.js / anim_sys.js / scene.js (in a temp copy of the module tree), each of which must trip
//                           a NAMED check. A mutant run (and the twin) plays the E5 / E6 battles to their first event only, and skips E5's Champion and Groudon battles.
//
//   node tools/pokemonarena_battle_trainer_test.mjs          ARENA_SKIP_MUTANTS=1 skips D; ARENA_VERBOSE=1 lists every check
// Pure ASCII. Writes only a temp copy of pokemonarena/js (for the mutants). Nothing decoded from the ROM is written anywhere.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const JS = path.join(root, 'pokemonarena', 'js');
const ROM_PATH = process.env.ARENA_ROM || path.join(root, 'gba', 'gbaWasm', 'roms', 'Pokemon SoulGold (v1.1.1).gba');
if (!fs.existsSync(ROM_PATH)) { console.error('ROM not found: ' + ROM_PATH); process.exit(2); }
const rom = new Uint8Array(fs.readFileSync(ROM_PATH));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'pokemonarena', 'text_manifest.json'), 'utf8'));
const J = (x) => JSON.stringify(x);
let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, detail) { if (cond) { pass++; if (process.env.ARENA_VERBOSE) console.log('  ok   ' + name); } else { fail++; failures.push(name); console.log('  FAIL ' + name + (detail ? ' -- ' + String(detail).slice(0, 300) : '')); } }

async function loadStack(dir, bust = '') {
  const u = (f) => import(pathToFileURL(path.join(dir, f)).href + bust);
  const [BO, TF, SG, MA, BS, T, MC, AI, SC, B, BT, RC, PD, TX, AS, RAM] = await Promise.all(['battle_boot.js', 'trainer_figures.js', 'speciesgfx.js', 'move_anim.js', 'battle_sys.js', 'tables.js', 'matchctl.js', 'ai.js', 'scene.js', 'battle_ui.js', 'battle_text.js', 'recap_model.js', 'page_draw.js', 'textfx.js', 'anim_sys.js', 'anim_ram.js'].map(u));
  return { BO, TF, SG, MA, BS, T, MC, AI, SC, B, BT, RC, PD, TX, AS, RAM, dir };
}

/* =================================================================================================== the page's own statements (E5 / E6) */
// battle_boot.js main() builds a battle's scene options inside the page (DOM, storage, network): it cannot run in Node. pageScene(src, which, values) cuts the statements that build them out of the
// module's SOURCE and evaluates them with `values` (a `with` scope: every other name they use is a callable stub, a global is the real one):
//   'cpu'    the CPU battle: from `const sceneOpts = {` up to `scene = createScene(sceneOpts);` (the Tower's resultOptions and the background are set between) -> sceneOpts
//   'online' the online battle: the argument of the `scene = createScene({ ... })` inside `const mountOnlineScene` -> that object
// So a check reads the options the page's own code builds: reverting or dropping a line there trips it. closeOf: the index of the bracket that closes src[open] (strings, templates, comments and
// regular expressions skipped).
function closeOf(src, open) {
  const pairs = { '(': ')', '{': '}', '[': ']' }, stack = [];
  let i = open;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "'" || ch === '"') { i++; while (i < src.length && src[i] !== ch) { if (src[i] === '\\') i++; i++; } continue; }
    if (ch === '`') { i++; while (i < src.length && src[i] !== '`') { if (src[i] === '\\') { i += 2; continue; } if (src[i] === '$' && src[i + 1] === '{') { i = closeOf(src, i + 1) + 1; continue; } i++; } continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (ch === '/') {
      let j = i - 1; while (j >= 0 && /\s/.test(src[j])) j--;
      if (j < 0 || '(,=:[!&|?{};+-*%<>~^'.includes(src[j])) { i++; while (i < src.length && src[i] !== '/') { if (src[i] === '\\') i++; else if (src[i] === '[') { while (i < src.length && src[i] !== ']') { if (src[i] === '\\') i++; i++; } } i++; } continue; }
    }
    if (pairs[ch]) stack.push(pairs[ch]);
    else if (ch === ')' || ch === '}' || ch === ']') { if (stack.pop() !== ch) throw new Error('unbalanced bracket at ' + i); if (!stack.length) return i; }
  }
  throw new Error('no closing bracket');
}
function pageScene(src, which, values) {
  let body;
  if (which === 'online') {
    const at = src.indexOf('const mountOnlineScene'), c = at < 0 ? -1 : src.indexOf('scene = createScene({', at);
    if (c < 0) throw new Error('battle_boot.js: the online scene is not built where it was');
    const open = c + 'scene = createScene('.length;
    body = 'return (' + src.slice(open, closeOf(src, open) + 1) + ');';
  } else {
    const s = src.indexOf('const sceneOpts = {'), e = s < 0 ? -1 : src.indexOf('scene = createScene(sceneOpts);', s);
    if (e < 0) throw new Error('battle_boot.js: the CPU scene is not built where it was');
    body = src.slice(s, e) + '\nreturn sceneOpts;';
  }
  const own = (k) => Object.prototype.hasOwnProperty.call(values, k);
  const stub = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : typeof k === 'symbol' ? undefined : stub), apply: () => stub, construct: () => stub });
  const scope = new Proxy({}, { has: (_t, k) => typeof k === 'string' && (own(k) || !(k in globalThis)), get: (_t, k) => (typeof k === 'symbol' ? undefined : own(k) ? values[k] : stub) });
  return new Function('scope', 'with (scope) {\n' + body + '\n}')(scope);          // (a Function body is sloppy code: `with` is allowed there)
}

/* =================================================================================================== the checks (any module tree) -> [failed check names] */
async function suite(M, o = {}) {
  const f = []; f.total = 0;
  const t = (name, cond, detail) => { f.total++; if (cond !== true) f.push(name + (detail ? ' [' + String(detail).slice(0, 200) + ']' : '')); else if (process.env.ARENA_VERBOSE && !o.quiet) console.log('  ok   ' + name); };
  const { BO, TF, SG } = M;
  const ALL = [0, 1, 2, 3, 4, 5, 6, 7];

  /* ---- A. the page's choices ---- */
  const card = (o2) => ({ made: true, look: null, front: null, back: null, partner: null, ...o2 });
  const S = (p, backs = ALL) => BO.trainerShown(p, backs);
  t('A1 name-fallback: no profile is "You" with the ROM\'s default back', J(S(null)) === J({ name: 'You', back: null }), J(S(null)));
  t('A1 name-fallback: an empty, a blank or a missing trainer name is "You"', ['', '   ', undefined, 7, null].every((n) => S({ trainerName: n, card: card({ back: 2 }) }).name === 'You'), J(['', '   '].map((n) => S({ trainerName: n }).name)));
  t('A1 name: a profile\'s trainer name is the player\'s name (trimmed)', S({ trainerName: ' Casey ', card: card() }).name === 'Casey' && S({ trainerName: 'ZZZZZZZZZZ' }).name === 'ZZZZZZZZZZ', S({ trainerName: ' Casey ' }).name);
  t('A1 name: a name longer than ' + BO.TRAINER_NAME_MAX + ' is cut to it', BO.TRAINER_NAME_MAX === 10 && S({ trainerName: 'ABCDEFGHIJKLMNOP' }).name === 'ABCDEFGHIJ', S({ trainerName: 'ABCDEFGHIJKLMNOP' }).name);
  t('A2 back-mapping: the card\'s back figure is handed over when the ROM draws it (0, 1, 5, 7)', [0, 1, 5, 7].every((b) => S({ trainerName: 'A', card: card({ back: b }) }).back === b), J([0, 1, 5, 7].map((b) => S({ trainerName: 'A', card: card({ back: b }) }).back)));
  t('A2 back-mapping: no figure chosen (null), a profile from before schema 6 (no card) and a broken card give null (the ROM\'s default)', S({ trainerName: 'A', card: card({ back: null }) }).back === null && S({ trainerName: 'A' }).back === null && S({ trainerName: 'A', card: 'x' }).back === null && S({ trainerName: 'A', card: card({ back: 2.5 }) }).back === null);
  t('A2 back-mapping: a figure the ROM cannot draw is not handed over (8 of [0..7], 3 of [0, 1], any of no list)', S({ card: card({ back: 8 }) }).back === null && S({ card: card({ back: 3 }) }, [0, 1]).back === null && S({ card: card({ back: 1 }) }, null).back === null && S({ card: card({ back: 1 }) }, [0, 1]).back === 1);
  const fronts = TF.frontChoices(rom);
  const sample = fronts.length ? [fronts[0], fronts[Math.floor(fronts.length / 2)], fronts[fronts.length - 1]] : [];
  let unused = -1; for (let p = 0; p < 256 && unused < 0; p++) if (!fronts.some((c) => c.pic === p)) unused = p;
  t('A3 foe-figure: an opponent\'s figure maps to the ROM trainer that shows it (trainerForFront), for three pictures of ' + fronts.length, sample.length === 3 && sample.every((c) => BO.foeTrainerFor(rom, c.pic) === c.trainerId && c.trainerId > 0), J(sample.map((c) => [c.pic, c.trainerId, BO.foeTrainerFor(rom, c.pic)])));
  t('A3 foe-figure: no figure (null, absent), a non-integer, or a picture no ROM trainer uses gives 0 (the page keeps its own choice)', [null, undefined, '5', 2.5, -1].every((x) => BO.foeTrainerFor(rom, x) === 0) && unused >= 0 && BO.foeTrainerFor(rom, unused) === 0, 'unused ' + unused);
  const CH = TF.backChoices(rom), NB = TF.BACK_FIGURE_COUNT, NT = SG.TRAINER_BACK_COUNT, NV = TF.BACK_VARIANTS.length;
  t('A2 back-mapping: with this ROM\'s back choices a palette variant is handed over (' + NT + ', ' + (NB - 1) + '), one past the back figures (' + NB + ') is not', [NT, NB - 1].every((b) => S({ card: card({ back: b }) }, CH).back === b) && S({ card: card({ back: NB }) }, CH).back === null, J([NT, NB - 1, NB].map((b) => S({ card: card({ back: b }) }, CH).back)));
  const grouped = []; for (let p = 0; p < NT; p++) { grouped.push(p); TF.BACK_VARIANTS.forEach((v, k) => { if (v[0] === p) grouped.push(NT + k); }); }
  const perPicture = Array.from({ length: NT }, (_v, p) => TF.BACK_VARIANTS.filter((v) => v[0] === p).length);
  t('A4 back-choices: on this ROM ' + NB + ' back figures, every index 0..' + (NB - 1) + ' once: the ' + NT + ' pictures of its back table, each followed by its ' + NV + ' palette variants (per picture ' + perPicture.join('/') + ')',
    NB === 59 && NT === 8 && NV === 51 && J(perPicture) === J([11, 0, 0, 7, 15, 13, 5, 0]) && J(CH) === J(grouped) && J([...CH].sort((a, b) => a - b)) === J(Array.from({ length: NB }, (_v, i) => i)), J([NB, NV, perPicture, CH]));
  t('A4 back-choices: a ROM this was not measured on keeps the two genders', J(TF.backChoices(new Uint8Array(64))) === J([0, 1]) && J(TF.backChoices(null)) === J([0, 1]), J(TF.backChoices(new Uint8Array(64))));
  // profile schema 7: card.battleBg, the background of the player's own battles against the CPU (a team, a Tower floor); an online battle keeps the pick both players share
  const EB = (p) => BO.battleEnvOf(p), lastEnv = M.B.ENV_COUNT - 1;
  t('A5 battle-background: the card\'s battleBg is the battle\'s background when the ROM has such an environment (0, 9, the last); none chosen, one past the ROM\'s table, junk, a card from before schema 7 and no profile give null (the battle picks its own, as before)',
    M.B.ENV_COUNT === 23 && [0, 9, lastEnv].every((e) => EB({ card: card({ battleBg: e }) }) === e) && [null, lastEnv + 1, 255, -1, 2.5, '3'].every((e) => EB({ card: card({ battleBg: e }) }) === null) && EB({ card: card() }) === null && EB({ card: 'junk' }) === null && EB(null) === null,
    J([M.B.ENV_COUNT, [0, 9, lastEnv, lastEnv + 1, '3'].map((e) => EB({ card: card({ battleBg: e }) }))]));

  /* ---- V. the back figures: what each one is ---- */
  {
    const u32 = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
    const sameFrames = (a, b) => a.length === b.length && a.every((fr, k) => fr.width === b[k].width && fr.height === b[k].height && fr.pixels.length === b[k].pixels.length && fr.pixels.every((v, i) => v === b[k].pixels[i]));
    const samePal = (a, b) => a.length === 16 && b.length === 16 && a.every((v, i) => v === b[i]);
    const ownPtr = (p) => u32(SG.TRAINER_BACK_TABLE + p * SG.TRAINER_BACK_STRIDE + 12);
    const old = [];
    for (let i = 0; i < NT; i++) {
      const f = TF.backFigure(rom, i), pic = TF.backFigurePicture(rom, i), tb = SG.trainerBack(rom, i);
      if (!f || f.kind !== 'table' || f.picture !== i || f.patch !== null || f.palette !== ownPtr(i) || !pic || !sameFrames(pic.frames, tb.frames) || !samePal(pic.palette, tb.palette) || TF.backLabel(i) !== String(i + 1)) old.push(i);
    }
    t('V1 old-backs: back 0..' + (NT - 1) + ' (every saved profile before the variants) are still the table\'s own pictures: kind table, no patch, the ROM\'s own palette pointer, frames and palette identical to speciesgfx.js trainerBack, labels 1..' + NT, old.length === 0, J(old));
    const fronts = new Map(), heads = new Map();
    const srcPal = (src, i) => { const m = src === 'front' ? fronts : heads; if (!m.has(i)) m.set(i, (src === 'front' ? SG.trainerFront(rom, i) : SG.trainerHead(rom, i)).palette); return m.get(i); };
    const srcPtr = (src, i) => (src === 'front' ? u32(SG.TRAINER_FRONT_TABLE + i * SG.TRAINER_FRONT_STRIDE + 12) : u32(SG.TRAINER_HEAD_TABLE + i * SG.TRAINER_HEAD_STRIDE + 4));
    const badV = [];
    TF.BACK_VARIANTS.forEach(([p, src, si], k) => {
      const i = NT + k, f = TF.backFigure(rom, i), pic = TF.backFigurePicture(rom, i);
      const okF = !!f && f.kind === 'variant' && f.picture === p && f.source === src && f.sourceIndex === si && f.palette === srcPtr(src, si) && f.palette !== ownPtr(p)
        && !!f.patch && f.patch.at === SG.TRAINER_BACK_TABLE + p * SG.TRAINER_BACK_STRIDE + 12 && f.patch.value === f.palette;
      if (!okF || !pic || pic.picture !== p || !sameFrames(pic.frames, SG.trainerBack(rom, p).frames) || !samePal(pic.palette, srcPal(src, si))) badV.push(i);
    });
    t('V2 variant-decode: every palette variant (' + NV + ') decodes: its picture\'s frames (trainerBack) in the palette of the ROM table entry it names (trainerFront / trainerHead), patching the back table\'s palette pointer of that picture only', badV.length === 0, J(badV));
    // V3: the rule, re-derived from the ROM (trainer_figures.js header): FIT = pixel-weighted Pearson correlation of brightness ranks; greedy by FIT; distance from the own palette and every kept one
    const rgb = (c) => [(c & 31) << 3, ((c >> 5) & 31) << 3, ((c >> 10) & 31) << 3];
    const lum = (c) => { const [r, g, b] = rgb(c); return 0.299 * r + 0.587 * g + 0.114 * b; };
    const rank = (xs) => { const s = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); const r = new Array(xs.length); s.forEach(([, i], k) => { r[i] = k; }); return r; };
    const pool = []; for (let i = 0; i < SG.TRAINER_FRONT_COUNT; i++) pool.push(['front', i]); for (let i = 0; i < SG.TRAINER_HEAD_COUNT; i++) pool.push(['head', i]);
    const derived = [], droppedFit = [], bestFit = [];
    for (let p = 0; p < NT; p++) {
      const tb = SG.trainerBack(rom, p), cnt = new Array(16).fill(0);
      for (const fr of tb.frames) for (const v of fr.pixels) cnt[v]++;
      const used = []; for (let u = 1; u < 16; u++) if (cnt[u]) used.push(u);
      const W = used.reduce((s, u) => s + cnt[u], 0);
      const dist = (a, b) => { let s = 0; for (const u of used) { const x = rgb(a[u]), y = rgb(b[u]); s += cnt[u] * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); } return s / W; };
      const rP = rank(used.map((u) => lum(tb.palette[u])));
      const fit = (pal) => {
        const rQ = rank(used.map((u) => lum(pal[u])));
        let mx = 0, my = 0; used.forEach((u, k) => { mx += cnt[u] * rP[k]; my += cnt[u] * rQ[k]; }); mx /= W; my /= W;
        let sxy = 0, sxx = 0, syy = 0; used.forEach((u, k) => { const w = cnt[u]; sxy += w * (rP[k] - mx) * (rQ[k] - my); sxx += w * (rP[k] - mx) ** 2; syy += w * (rQ[k] - my) ** 2; });
        return sxy / Math.sqrt(sxx * syy || 1);
      };
      const cands = []; let best = 0;
      for (const [src, i] of pool) {
        const pal = srcPal(src, i), c = fit(pal); if (c > best) best = c;
        const dropped = TF.BACK_VARIANT_DROPPED.some((d) => d[0] === p && d[1] === src && d[2] === i);
        if (dropped) { droppedFit.push(c >= TF.BACK_VARIANT_RULE.fit ? 1 : 0); continue; }
        if (c >= TF.BACK_VARIANT_RULE.fit) cands.push({ src, i, c, pal });
      }
      bestFit.push(Math.round(best * 1000) / 1000);
      cands.sort((a, b) => b.c - a.c || (a.src === b.src ? a.i - b.i : a.src === 'front' ? -1 : 1));
      const kept = [];
      for (const q of cands) { if (dist(q.pal, tb.palette) < TF.BACK_VARIANT_RULE.distance || kept.some((k) => dist(q.pal, k.pal) < TF.BACK_VARIANT_RULE.distance)) continue; kept.push(q); derived.push([p, q.src, q.i]); }
    }
    t('V3 variant-rule: the rule (FIT >= ' + TF.BACK_VARIANT_RULE.fit + ', greedy, distance >= ' + TF.BACK_VARIANT_RULE.distance + ') re-derived from the ROM gives BACK_VARIANTS exactly, in order; each of the ' + TF.BACK_VARIANT_DROPPED.length + ' dropped by eye did pass FIT; best FIT of Lyra 0.689, Lance 0.604',
      J(derived) === J(TF.BACK_VARIANTS) && droppedFit.length === TF.BACK_VARIANT_DROPPED.length && droppedFit.every((x) => x === 1) && bestFit[1] === 0.689 && bestFit[7] === 0.604, J([derived.length, droppedFit, bestFit]));
    const labels = CH.map((i) => TF.backLabel(i));
    t('V4 back-labels: every back figure has its own picker label (the picture\'s number, then B, C ... for its variants: 8 is 1B, 18 is 1L, 19 is 4B); none past the figures',
      new Set(labels).size === NB && labels.every((l) => /^[1-8][B-Z]?$/.test(l)) && TF.backLabel(NT) === '1B' && TF.backLabel(18) === '1L' && TF.backLabel(19) === '4B' && TF.backLabel(NB) === '' && TF.backLabel(-1) === '' && TF.backLabel(2.5) === '', J(labels));
    t('V5 back-figure: nothing past the figures, nothing that is not a whole number, and no variant on a ROM this was not measured on', [NB, -1, 2.5, '8', null].every((i) => TF.backFigure(rom, i) === null && TF.backFigurePicture(rom, i) === null) && TF.backFigure(new Uint8Array(64), NT) === null && TF.backFigure(null, 0) === null, J([NB, -1].map((i) => TF.backFigure(rom, i))));
  }

  /* ---- B. the ROM draws it ---- */
  {
    const an = await M.MA.createMoveAnimator({ rom });
    const AT = 48, STAND = 100, THROW = [186, 232];          // where (x, y) and when (frames) the player's trainer stands in the opening (measured: frames 44..188 at 48,48 for every index) and throws
    const pixOf = (pic) => pic.frames.map((fr) => { const px = []; for (let y = 0; y < fr.height; y++) for (let x = 0; x < fr.width; x++) { const v = fr.pixels[y * fr.width + x]; if (v) { const c = pic.palette[v]; px.push([x, y, c & 31, (c >> 5) & 31, (c >> 10) & 31]); } } return px; });
    const figs = new Map(CH.map((i) => { const pic = TF.backFigurePicture(rom, i); return [i, pic ? pixOf(pic) : []]; }));
    const drawnAt = (img, px, X, Y) => { let n = 0; for (const [x, y, r, g, b] of px) { const sx = X + x, sy = Y + y; if (sx < 0 || sx >= 240 || sy < 0 || sy >= 160) continue; n++; const p = (sy * 240 + sx) * 4; if ((img[p] >> 3) !== r || (img[p + 1] >> 3) !== g || (img[p + 2] >> 3) !== b) return false; } return n >= 200; };
    const fnvMasked = (a) => { let h = 0x811c9dc5; for (let i = 0; i < a.length; i++) { const p = i >> 2, x = p % 240, y = (p / 240) | 0; const v = x < 120 && y >= 40 && y < 112 ? 0 : a[i]; h = Math.imul(h ^ v, 16777619) >>> 0; } return h; };
    const fnv = (a) => { let h = 0x811c9dc5; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) >>> 0; return h; };
    // one run of the ROM's own trainer intro with the save block's gender byte from `gender`; `watch`: [figure pixels to find during the throw, figure pixels that must never be drawn]
    const shot = (gender, watch) => { try { return shot0(gender, watch); } catch (e) { return { obj: new Uint8Array(240 * 160 * 4), full: -1, outside: -1, frame: -1, thrown: [], foreign: -1, err: String(e && e.message ? e.message : e).slice(0, 80) }; } };
    const shot0 = (gender, watch) => {
      const run = an.start('system', 1, { foe: { species: 19, level: 5 }, player: { species: 4, level: 5 }, seed: 5, maxFrames: 900, ...(gender !== undefined ? { gender } : {}) });
      for (let i = 0; i < STAND && !run.done; i++) run.step();
      const obj = Uint8Array.from(run.draw(null, { layers: 0x10 })), all = Uint8Array.from(run.draw(null));
      const r = { obj, full: fnv(all), outside: fnvMasked(all), frame: run.frame, thrown: [], foreign: 0 };
      if (watch) {
        const [mine, never] = watch, seen = new Set();
        const look = (img) => { for (let X = -64; X <= 120; X++) { mine.forEach((px, k) => { if (!seen.has(k) && drawnAt(img, px, X, AT)) seen.add(k); }); if (never) for (const px of never) if (drawnAt(img, px, X, AT)) r.foreign++; } };
        look(obj);
        while (!run.done && run.frame < THROW[1]) { run.step(); if (run.frame >= THROW[0]) look(run.draw(null, { layers: 0x10 })); }
        r.thrown = [...seen].sort((a, b) => a - b);
      }
      if (typeof run.dispose === 'function') run.dispose();
      return r;
    };
    const ownOf = (i) => { const f = TF.backFigure(rom, i); return f && f.kind === 'variant' ? figs.get(f.picture) : null; };
    // the throw is searched for every figure on the real tree; a mutant / twin run (o.quiet) searches the table's 8 and the first and last variant of each picture (every one is checked standing)
    const picOf = (i) => { const f = TF.backFigure(rom, i); return f ? f.picture : -1; };
    const watched = o.quiet ? CH.filter((i, k) => i < NT || picOf(CH[k - 1]) !== picOf(i) || k + 1 === CH.length || picOf(CH[k + 1]) !== picOf(i)) : CH;
    const shots = new Map(CH.map((i) => [i, shot(i, watched.includes(i) ? [figs.get(i), ownOf(i)] : null)]));
    const sh = (i) => { if (!shots.has(i)) shots.set(i, shot(i)); return shots.get(i); };          // an index the checks below compare with, shot when the choices lack it (a mutant)
    const seenAs = CH.map((i) => CH.filter((j) => figs.get(j).some((px) => drawnAt(sh(i).obj, px, AT, AT))));
    t('B1 rom-back: every back choice (' + CH.length + ': ' + CH.join(',') + ') draws its own picture pixel-exact, in ITS palette (a variant: the ROM palette it names), where the genders stand, and no other back figure', CH.every((i) => sh(i).frame === STAND) && seenAs.every((js, k) => js.length === 1 && js[0] === CH[k]), J(seenAs));
    t('B2 rom-back: nothing else of the picture changes with the back figure (outside the trainer\'s area every figure is figure 0), and no two figures draw the same picture', CH.every((i) => sh(i).outside === sh(0).outside) && new Set(CH.map((i) => sh(i).full)).size === CH.length, J(CH.map((i) => [i, sh(i).outside.toString(16), sh(i).full.toString(16)])));
    const badThrow = watched.filter((i) => { const s = sh(i); return s.thrown.length !== figs.get(i).length || s.foreign !== 0; });
    t('B4 rom-back-throw: during the throw (frames ' + THROW.join('..') + ') every frame of the picture of every back choice searched (' + watched.length + ') is drawn pixel-exact in its palette, and a variant\'s picture never appears in its own palette', badThrow.length === 0, J(badThrow.map((i) => [i, sh(i).thrown, figs.get(i).length, sh(i).foreign])));
    const sM = shot('M'), sF = shot('F'), sOut = shot(NB), sNeg = shot(-1), sNone = shot(undefined);
    t('B3 rom-back: "M" and "F" are indexes 0 and 1; no gender is 0', sM.full === sh(0).full && sF.full === sh(1).full && sNone.full === sh(0).full);
    t('B3 rom-back: an index outside the back figures (' + NB + ', -1) is written as 0, never read past the table', sOut.full === sh(0).full && sNeg.full === sh(0).full, J([sOut.full, sNeg.full, sh(0).full]));
    // B6: one engine, a variant then its own picture (the pool above has three engines, so a run rarely follows a variant of its own picture on the same one)
    const an3 = await M.MA.createMoveAnimator({ rom, systemEngines: 1 });
    const at = (gender) => { const run = an3.start('system', 1, { foe: { species: 19, level: 5 }, player: { species: 4, level: 5 }, seed: 5, maxFrames: 900, gender }); for (let i = 0; i < STAND && !run.done; i++) run.step(); const h = fnv(run.draw(null)); if (typeof run.dispose === 'function') run.dispose(); return h; };
    const r1 = at(NT), r2 = at(0);
    t('B6 rom-back-reuse: on ONE engine, picture 0 right after its variant ' + NT + ' is drawn exactly as on its own (a variant\'s palette does not stay for the next run)', r1 === sh(NT).full && r2 === sh(0).full, J([r1, sh(NT).full, r2, sh(0).full]));
    // B5: the battle-state cache (battle_sys.js fingerprint) keeps a variant's state apart from its picture's: the variant's palette is read from the ROM, not from RAM
    const an2 = await M.MA.createMoveAnimator({ rom });
    const ev = (gender) => { const run = an2.start('system', 2, { foe: { species: 19, level: 5 }, player: { species: 4, level: 5 }, seed: 5, maxFrames: 400, gender }); let h = 0x811c9dc5, n = 0; while (!run.done && n < 400) { run.step(); const a = run.draw(null); for (let i = 0; i < a.length; i += 61) h = Math.imul(h ^ a[i], 16777619) >>> 0; n++; } if (typeof run.dispose === 'function') run.dispose(); return h + '/' + n; };
    const e0 = ev(0), e8 = ev(NT), e0b = ev(0), e8b = ev(NT);
    t('B5 rom-back-cache: a palette variant (' + NT + ') and its picture (0) are two battle states in the cache (two misses, then two hits), and a run restored from it draws what the first one drew', an2.system.cacheMisses === 2 && an2.system.cacheHits === 2 && e0 === e0b && e8 === e8b, J([an2.system.cacheMisses, an2.system.cacheHits, e0, e8, e0b, e8b]));
  }

  /* ---- C. the name in the battle ---- */
  {
    const { T, MC, AI, SC, B, BT, RC, PD, TX } = M;
    const pack = T.loadPack(rom, { verify: 'header', dexText: false });
    const ui = B.createBattleUi(rom), text = BT.loadBattleText(rom, manifest), pd = PD.createPageDrawer(ui);
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    const widest = (font, set) => [...set].sort((a, b) => ui.measure(font, b) - ui.measure(font, a))[0];
    const NAME = widest('normal', letters).repeat(10), LABEL = widest('small', letters.toUpperCase()).repeat(10);
    // C1: the one battle sentence that names the player (the ROM's "{f} went back to {35}!", {35} = the owner: the player's own name for the player's Pokemon)
    const went = text.compose('wentback', { subj: 'Feraligatr', ownerName: NAME });
    const tw = TX.createTypewriter({ text: ui.safeText(went), measure: (s) => ui.measure('normal', s), maxWidth: ui.R.msg.w - 4 });
    const lines = tw.pages.flat();
    const widths = lines.map((l) => ui.measure('normal', l));
    t('C1 name-sentence: "<mon> went back to <name>!" names the player, and with 10 of the widest letters it wraps inside the message box (' + (ui.R.msg.w - 4) + ' px a line)', went === 'Feraligatr went back to ' + NAME + '!' && lines.length >= 1 && widths.every((w) => w <= ui.R.msg.w - 4), J([went, tw.pages, widths]));
    // C2 / C3: a real battle to its result with that name
    const play = (playerName) => {
      const A = MC.randomTeam(pack, 61001, 6), Bt = MC.randomTeam(pack, 61002, 6);
      const ctl = MC.createMatchController({ pack, teams: [A.recs, Bt.recs], seed: 61, pick: 3, names: ['You', 'CPU Normal'], sides: [{ kind: 'human' }, { kind: 'cpu', level: 'normal', seed: 66 }] });
      const scene = SC.createScene({ ui, pack, text, ctl, viewSide: 0, env: 0, textSpeed: 'fast', meta: [A.meta, Bt.meta], trainer: 'CPU Normal', ...(playerName !== undefined ? { playerName } : {}), resultOptions: ['REMATCH', 'NEW BATTLE', 'BACK TO HUB'] });
      ctl.start(); scene.begin();
      const ai = AI.createAi({ pack, level: 'normal', seed: 7 });
      let n = 0;
      while (n++ < 700000 && scene.mode !== 'result') {
        scene.tick();
        if (scene.mode === 'steps' && scene.S.cur && scene.S.cur.t === 'text') scene.press('a');
        const m = scene.mode;
        if (m === 'preview') { const p = scene.S.preview; if (p.picks.length < p.pick) { scene.press('a'); if (scene.mode === 'preview') scene.press('down'); } }
        else if (m === 'confirm') scene.press('a');
        else if (m === 'action' || m === 'moves' || m === 'party') { const req = ctl.pending(0); if (req) { const c = ai.choose(req, ctl.view(0), { previewInfo: { foe: ctl.previewInfo[1] } }); scene.S.mode = 'steps'; ctl.submit(0, c); scene.S.party = null; scene.S.mode = 'steps'; } }
      }
      return scene;
    };
    const sc = play(NAME);
    const res = sc.mode === 'result' ? sc.view().result : null;
    t('C2 name-result: the result screen labels the player\'s row with the name (upper case), set inside the screen in the small ROM font', !!res && res.mineLabel === NAME.toUpperCase() && 8 + ui.measure('small', ui.safeText(res.mineLabel)) <= 240, J(res && res.mineLabel));
    let pages = [];
    if (res) {
      for (let i = 0; i < SC.RESULT_GUARD_FRAMES + 5; i++) sc.tick();
      sc.S.result.cursor = -1; sc.press('a');
      if (sc.mode === 'recap') for (let i = 0; i < 7; i++) { sc.S.recap.page = i; const v = sc.view(); if (v.screen !== 'recap' || !v.recap.page || v.recap.index !== i) break; pages.push(v.recap.page); }
    }
    const withName = RC.allCells(pages).filter((c) => c.t === NAME.toUpperCase());
    const bad = withName.filter((c) => { const r = pd.fit(c); const x0 = c.a === 'r' ? c.x + c.w - r.w : c.a === 'c' ? c.x + Math.floor((c.w - r.w) / 2) : c.x; return r.cut || x0 < 0 || x0 + r.w > RC.PAGE_W; });
    t('C3 name-recap: the recap the scene builds labels the player with the name on its team, moves and compare pages (' + withName.length + ' cells), every one set without a cut inside the window', pages.length === 7 && withName.length >= 3 && new Set(withName.map((c) => c.page)).size >= 3 && bad.length === 0, J({ pages: pages.length, cells: withName.map((c) => c.page + ':' + c.w), bad: bad.map((c) => c.page) }));
    const L2 = RC.buildRecapPages(sc.summary(), { mineLabel: LABEL, foeLabel: LABEL });
    const cut2 = RC.allCells(L2).filter((c) => c.t === LABEL && pd.fit(c).cut);
    t('C3 name-recap: 10 of the widest upper-case letters on BOTH sides fit every recap cell without a cut', RC.allCells(L2).filter((c) => c.t === LABEL).length >= 6 && cut2.length === 0, J(cut2.map((c) => c.page + ':' + c.w)));
    const plain = play(undefined), pres = plain.mode === 'result' ? plain.view().result : null;
    t('C4 name-fallback: a scene given no name still says YOU (the battle before profiles had names)', !!pres && pres.mineLabel === 'YOU', J(pres && pres.mineLabel));
  }

  /* ---- E. THE BACKGROUND HOLDS (review findings L1 / L2): battle_sys.js fixedEnvironmentWords, anim_sys.js trainerEnvironment, scene.js bgRecord, battle_boot.js battleBackground ---- */
  {
    const { AS, MA, BS, BO: BOE, SC, MC, B, T, BT } = M;
    const ui = B.createBattleUi(rom);
    const pack = T.loadPack(rom, { verify: 'header', dexText: false }), text = BT.loadBattleText(rom, manifest);
    const clsOf = (id) => rom[0x497FBC + id * 52 + 28];          // anim_sys.js TRAINERS: gTrainers at 0x497FBC, 52 bytes a trainer, the class at +28
    const choices = AS.trainerChoices(rom);
    const LEADER = choices.normal.find((id) => clsOf(id) === 32), CHAMP = choices.hard.find((id) => clsOf(id) === 38), OTHER = choices.normal.find((id) => clsOf(id) !== 32 && clsOf(id) !== 38);
    const fnv32 = (a) => { let h = 0x811c9dc5; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) >>> 0; return h; };
    // the share of rows 0..111 (above the text box) whose pixels equal environment record i's picture (battle_ui.js envBackground, 5 bits a channel), and the record it equals best
    const score = (a, b) => { let same = 0; for (let y = 0; y < 112; y++) for (let x = 0; x < 240; x++) { const p = (y * 240 + x) * 4; if ((a[p] >> 3) === (b[p] >> 3) && (a[p + 1] >> 3) === (b[p + 1] >> 3) && (a[p + 2] >> 3) === (b[p + 2] >> 3)) same++; } return same / (112 * 240); };
    const best = (bg) => { let bi = -1, bs = -1; for (let i = 0; i < B.ENV_COUNT; i++) { const s = score(bg, ui.env(i).rgba); if (s > bs) { bs = s; bi = i; } } return [bi, Math.round(bs * 100)]; };
    const X = 3;          // the chosen background of the checks below (the finding's example)
    const h16 = (o) => rom[o] | (rom[o + 1] << 8);
    // E0: the ROM word. GetBattleEnvironment's first two instructions read as `mov r0, #record; bx lr`: every branch of the function (a Leader's / Champion's class, a Groudon foe, link) answers the record
    const W = typeof BS.fixedEnvironmentWords === 'function' ? BS.fixedEnvironmentWords : () => null;
    const ENTRY = 0x5ac74, wordOf = (r) => ((0x4770 << 16) | 0x2000 | r) >>> 0;
    const wordOk = (r) => { const w = W(rom, r); return Array.isArray(w) && w.length === 1 && J(w[0]) === J([ENTRY, wordOf(r)]); };
    const small = rom.slice(0, 0x60000), smallBad = rom.slice(0, 0x60000); smallBad[0x5ad8a] = 0x14;          // the ROM's code alone, and that code with the Champion's answer changed (`mov r0, #20`)
    t('E0 bg-word: GetBattleEnvironment (ROM 0x0805ac74, `push {r4-r7, lr}; mov lr, r8`) reads as `mov r0, #record; bx lr` for record 0, ' + X + ', 12, 19, 22, 255: ONE word, so every branch answers the record; no word for -1, 256, 2.5, \'3\', true, a ROM without that code or with another Champion answer',
      h16(ENTRY) === 0xb5f0 && h16(ENTRY + 2) === 0x46c6 && [0, X, 12, 19, 22, 255].every(wordOk) && [-1, 256, 2.5, '3', true].every((e) => W(rom, e) === null) && J(W(small, X)) === J(W(rom, X)) && W(smallBad, X) === null && W(new Uint8Array(0x60000), X) === null,
      J([W(rom, X), W(small, X), W(smallBad, X)]));
    // E7: the overlay itself (anim_ram.js romWords): every read size of an overridden word gives its bytes, the word next to it and the ROM buffer stay the ROM's, null gives the ROM back
    {
      const mem = new M.RAM.GbaMem(rom), A0 = 0x0805ad88, V = 0x20031234, before = [mem.read32(A0), mem.read32(A0 + 4), rom[0x5ad88]];
      mem.romWords = new Map([[0x5ad88, V]]);
      const got = [mem.read32(A0), mem.read16(A0), mem.read16(A0 + 2), mem.read8(A0), mem.read8(A0 + 1), mem.read8(A0 + 2), mem.read8(A0 + 3), mem.read32(0x0a05ad88), mem.read32(A0 + 4), mem.read16(A0 + 4), mem.read8(A0 - 1)];
      mem.romWords = null;
      const back = [mem.read32(A0), mem.read16(A0 + 2), mem.read8(A0 + 3)];
      t('E7 bg-overlay: a word of mem.romWords is read as its value by 32-, 16- (an instruction fetch) and 8-bit reads, in every mirror; the next word, the byte before and the ROM buffer stay the ROM\'s; romWords = null reads the ROM again',
        J(got) === J([V, 0x1234, 0x2003, 0x34, 0x12, 0x03, 0x20, V, before[1], before[1] & 0xffff, rom[0x5ad87]]) && rom[0x5ad88] === before[2] && J(back) === J([before[0], before[0] >>> 16, before[0] >>> 24]), J([got, back, before]));
    }
    // E1 / E2 / E3 / E8: the ROM's own runs (the opening without keys: 240 frames; the events to their end); `layers` 0x08 = BG3 alone, 0x1f = every layer
    const an = await MA.createMoveAnimator({ rom });
    const bgRun = (anim, id, trainer, env, fixed, o2 = {}) => {
      const run = anim.start('system', id, { foe: { species: o2.foe || 19, level: 5 }, player: { species: 4, level: 5 }, seed: 5, maxFrames: id === 1 ? 240 : 600, environment: env, trainer, ...(id === 1 ? { keys: null } : {}), ...(fixed === true || Number.isInteger(fixed) ? { environmentFixed: fixed } : {}) });
      const seq = []; let last = null;
      while (!run.done) { run.step(); last = Uint8Array.from(run.draw(null, { layers: o2.layers || 0x08 })); seq.push(fnv32(last)); }
      const bg = o2.layers ? Uint8Array.from(run.draw(null, { layers: 0x08 })) : last;
      if (typeof run.dispose === 'function') run.dispose();
      return { seq: seq.join(','), set: [...new Set(seq)].sort((a, b) => a - b).join(','), n: seq.length, end: best(bg), last: fnv32(bg), pic: bg };
    };
    const IDS = [1, 8, 9];
    const ctrl = IDS.map((id) => bgRun(an, id, OTHER, X, true));
    const lead = IDS.map((id) => bgRun(an, id, LEADER, X, true)), champ = IDS.map((id) => bgRun(an, id, CHAMP, X, true));
    t('E1 bg-holds: with ctx.environmentFixed the ROM\'s opening (1), the foe\'s send-out (8) and its recall (9) against a Leader (trainer ' + LEADER + ', class ' + clsOf(LEADER) + ') and a Champion (' + CHAMP + ', class ' + clsOf(CHAMP) + ') draw BG3 frame for frame as against a foe of another class (' + OTHER + ', class ' + clsOf(OTHER) + '), ending on record ' + X,
      clsOf(LEADER) === 32 && clsOf(CHAMP) === 38 && ctrl.every((r) => r.end[0] === X && r.end[1] >= 90 && r.n > 20) && IDS.every((_id, k) => lead[k].seq === ctrl[k].seq && champ[k].seq === ctrl[k].seq),
      J({ ctrl: ctrl.map((r) => [r.n, r.end]), lead: lead.map((r, k) => [r.n, r.end, r.seq === ctrl[k].seq]), champ: champ.map((r, k) => [r.n, r.end, r.seq === ctrl[k].seq]) }));
    // E2: without it the ROM's own choice; and held AT the ROM's own record (an integer environmentFixed on the environment X: what scene.js hands over for "THE BATTLE CHOOSES") the runs are the
    // ROM's own, every layer, frame for frame (what the function skips changes nothing else)
    const own = [bgRun(an, 1, LEADER, X, false), bgRun(an, 8, LEADER, X, false), bgRun(an, 1, CHAMP, X, false), bgRun(an, 8, CHAMP, X, false), bgRun(an, 1, OTHER, X, false)];
    const ids2 = o.quiet ? [1, 8] : [1, 8, 9];
    const asOwn = [[LEADER, 12], [CHAMP, 19], [OTHER, X]].flatMap(([tr, rec]) => ids2.map((id) => { const a = bgRun(an, id, tr, X, false, { layers: 0x1f }), b = bgRun(an, id, tr, X, rec, { layers: 0x1f }); return [tr, id, a.n, a.seq === b.seq, a.end[0], b.end[0]]; }));
    t('E2 bg-rom-choice: without ctx.environmentFixed the ROM\'s own choice stays: a Leader\'s opening and send-out end on record 12, a Champion\'s on 19, another class\'s on the environment (' + X + '); held at the ROM\'s own record (12 / 19 / ' + X + ', the environment ' + X + ') the opening, send-out' + (ids2.length > 2 ? ' and recall' : '') + ' are the ROM\'s own frames, every layer',
      own[0].end[0] === 12 && own[1].end[0] === 12 && own[2].end[0] === 19 && own[3].end[0] === 19 && own[4].end[0] === X && own.every((r) => r.end[1] >= 90) && own[4].seq === ctrl[0].seq
      && asOwn.every((x) => x[2] > 20 && x[3] === true && x[4] === x[5]), J({ own: own.map((r) => [r.n, r.end]), asOwn }));
    const anC = await MA.createMoveAnimator({ rom }), one = await MA.createMoveAnimator({ rom, systemEngines: 1 });
    const c1 = bgRun(anC, 8, LEADER, X, false), c2 = bgRun(anC, 8, LEADER, X, true), c3 = bgRun(anC, 8, LEADER, X, true);
    const o1 = bgRun(one, 8, LEADER, X, true), o2 = bgRun(one, 8, LEADER, X, false);
    t('E3 bg-cache: the battle-state cache keeps a held background apart from the ROM\'s choice (a Leader\'s send-out: the ROM\'s choice, then held twice: 12, ' + X + ', ' + X + ', two misses then a hit), and on ONE engine a held run leaves nothing for the next (held, then not: ' + X + ', 12)',
      c1.end[0] === 12 && c2.end[0] === X && c3.end[0] === X && c3.seq === c2.seq && anC.system.cacheMisses === 2 && anC.system.cacheHits === 1 && o1.end[0] === X && o2.end[0] === 12, J([c1.end, c2.end, c3.end, anC.system.cacheMisses, anC.system.cacheHits, o1.end, o2.end]));
    // E8 (L1, second review): a run with NO trainer (a hit, a faint, the player's own send-out / recall) beside a Groudon foe (species 383 / 955): the ROM answers record 33 whatever the environment
    // (its BG3 is exactly the record-33 picture: the same run with a Rattata foe on environment 33); held, its BG3 frames are those the same run draws with a Rattata foe, ending on X
    const G = o.quiet ? [6, 7] : [2, 3, 4, 5, 6, 7];
    const gr = G.map((id) => {
      const ref33 = bgRun(an, id, 0, 33, false), rat = bgRun(an, id, 0, X, true), g383 = bgRun(an, id, 0, X, false, { foe: 383 }), g955 = bgRun(an, id, 0, X, false, { foe: 955 });
      const h383 = bgRun(an, id, 0, X, true, { foe: 383 }), h955 = bgRun(an, id, 0, X, true, { foe: 955 });
      return { id, own: g383.last === ref33.last && g955.last === ref33.last && ref33.last !== rat.last, held: h383.set === rat.set && h955.set === rat.set && rat.end[0] === X && rat.end[1] >= 90 };
    });
    t('E8 bg-groudon: in a run with no trainer (ids ' + G.join(', ') + ') a Groudon foe (species 383 and 955, both named ' + (pack.species[383] || {}).name + ') makes the ROM draw record 33 on environment ' + X + '; with ctx.environmentFixed every BG3 frame is the one the same run draws with a Rattata foe, ending on ' + X,
      pack.species[383].name === 'Groudon' && pack.species[955].name === 'Groudon' && gr.every((x) => x.own && x.held), J(gr));
    const pic33 = bgRun(an, 6, 0, 33, false).pic;          // the ROM's record-33 picture (fight() below tells it from the 23 records)
    // E9: anim_sys.js trainerEnvironment (what "THE BATTLE CHOOSES" holds) answers what the ROM's own GetBattleEnvironment answers in a trainer battle, for EVERY trainer of the table (1..1163) on two
    // terrains: the function called on an engine in a run's state (battle flags 8, gTrainerBattleOpponent_A = the id; the environment hook writes the terrain)
    {
      const an1 = await MA.createMoveAnimator({ rom, systemEngines: 1 });
      { const r = an1.start('system', 1, { foe: { species: 19, level: 5 }, player: { species: 4, level: 5 }, seed: 5, maxFrames: 30, environment: X, trainer: OTHER, keys: null }); while (!r.done) r.step(); if (typeof r.dispose === 'function') r.dispose(); }
      const eng = an1.system.slots[0].engine, mem = eng.mem; mem.romWords = null;
      const TE = typeof AS.trainerEnvironment === 'function' ? AS.trainerEnvironment : (_r, _t, e) => e;
      const alt = Uint8Array.from(rom); alt[0x5ae0e] = 0x0d;          // the ROM with the Leader's answer changed (`mov r0, #13`): not the code this was read from
      const bad = [], answers = {};
      for (const terrain of [X, 7]) for (let id = 1; id < 1164; id++) {
        mem.write32(MA.AD.battleTypeFlags, 8); mem.write8(BS.SYS.trainerStruct + 2, id & 255); mem.write8(BS.SYS.trainerStruct + 3, id >>> 8); eng.environment = terrain;
        const want = eng.call(BS.SYS.getBattleEnvironment, []), got = TE(rom, id, terrain);
        answers[want] = (answers[want] || 0) + 1;
        if (got !== want) bad.push([id, terrain, want, got]);
      }
      t('E9 bg-mirror: anim_sys.js trainerEnvironment answers what the ROM\'s own GetBattleEnvironment answers for every trainer id 1..1163 on terrains ' + X + ' and 7 (40 Leaders: 12, 5 Champions: 19, the rest the terrain); a ROM whose code differs, or no trainer of the table, gives the terrain',
        bad.length === 0 && answers[12] === 80 && answers[19] === 10 && answers[X] === 1118 && answers[7] === 1118 && TE(rom, LEADER, X) === 12 && TE(alt, LEADER, X) === X && [0, 1164, 2.5, '43', null].every((tr) => TE(rom, tr, X) === X),
        J({ bad: bad.slice(0, 5), nBad: bad.length, answers }));
    }
    // E4: the page's choice (battle_boot.js battleBackground; before it the page passed env alone: `shown.env !== null ? shown.env : spec.seed % 9`, and online `info.seed % 9`)
    const bgOf = typeof BOE.battleBackground === 'function' ? BOE.battleBackground : (c, s, on) => ({ env: !on && Number.isInteger(c) ? c : s % 9 });
    const plain = (b) => J({ env: b.env, envFixed: b.envFixed, envOf: typeof b.envOf });
    const none = bgOf(null, 1000, false, rom), noneOf = typeof none.envOf === 'function' ? [none.envOf(LEADER), none.envOf(CHAMP), none.envOf(OTHER)] : null;
    t('E4 bg-page: every battle HOLDS its background: a CPU battle the chosen one (0, ' + X + ', 22); none chosen the seed\'s terrain and the ROM\'s own pick for the foe (envOf: a Leader 12, a Champion 19, another trainer the seed\'s pick; given no ROM, the seed\'s pick); an online battle the seed\'s pick and no ROM pick, whatever this player chose',
      [0, X, 22].every((e) => plain(bgOf(e, 1000, false, rom)) === J({ env: e, envFixed: true, envOf: 'undefined' })) && plain(none) === J({ env: 1000 % 9, envFixed: true, envOf: 'function' }) && J(noneOf) === J([12, 19, 1000 % 9])
      && plain(bgOf(null, 1000)) === J({ env: 1000 % 9, envFixed: true, envOf: 'undefined' }) && [null, 0, 7, 22].every((e) => plain(bgOf(e, 4242, true, rom)) === J({ env: 4242 % 9, envFixed: true, envOf: 'undefined' })),
      J([plain(bgOf(X, 1000, false, rom)), plain(none), noneOf, plain(bgOf(null, 1000)), plain(bgOf(null, 4242, true, rom)), plain(bgOf(7, 4242, true, rom))]));
    // E5 / E6: THE PAGE'S OWN STATEMENTS. battle_boot.js main() cannot run here (no DOM), so the statements that build a battle's scene options (the CPU battle's `const sceneOpts = ...` up to
    // createScene, the online battle's createScene({ ... })) are cut out of ITS source (of the module tree under test: a mutant's too) and evaluated with a battle's values (pageScene; every other
    // name they use is a stub). A scene with those options then plays a battle with the real ROM animator, and every background it shows is read:
    const bootSrc = fs.readFileSync(path.join(M.dir, 'battle_boot.js'), 'utf8');
    const PICK = ['env', 'envFixed', 'envOf', 'foeTrainer', 'trainerChoices', 'cpuLevel', 'animSeed', 'viewSide', 'meta'];
    const pageOpts = (which, values) => {
      let all; try { all = pageScene(bootSrc, which, { battleBackground: BOE.battleBackground, trainerChoicesOf: () => choices, resuming: false, animator: null, params: { speed: 'fast' }, ...values }); } catch (e) { return { error: String(e && e.message ? e.message : e).slice(0, 120) }; }
      const out = {}; for (const k of PICK) if (Object.prototype.hasOwnProperty.call(all, k)) out[k] = all[k];
      return out;
    };
    const animOn = () => { const c = { on: true, speed: 1, skip: false }; return { get: () => Object.assign({}, c), set(p) { Object.assign(c, p); return Object.assign({}, c); } }; };
    // fight(): the scene to `until(runs)` (a run = one system run on screen: { id, recs, hs, ctx }): every BG3 frame a run puts on screen gives the record it shows (the best of the ENV_COUNT records
    // and the ROM's record-33 picture, at >= 50% of rows 0..111; a fade nothing reaches is not counted; hs: its distinct frames in order), every tick between the runs the view's env (what
    // battle_ui.js draws), and every system ctx handed to the animator
    const fight = (ctl, sceneOpts, until, maxTicks) => {
      const ctxs = [], handles = []; let cur = null;
      const wrapped = { available: (k, i) => an.available(k, i),
        start: (k, i, c) => { const r = an.start(k, i, c); if (k === 'system') { ctxs.push({ id: i, c }); cur = { run: r, id: i, c }; handles.push(r); } return r; },
        prepare: (k, i, c) => {
          const h = an.prepare(k, i, c); if (k !== 'system') return h;
          ctxs.push({ id: i, c }); handles.push(h);
          return { advance: (ms) => h.advance(ms), begin: () => { const r = h.begin(); cur = { run: r, id: i, c }; return r; }, dispose: () => h.dispose(), get ready() { return h.ready; }, get phase() { return h.phase; }, get error() { return h.error; }, get profile() { return h.profile; }, get cache() { return h.cache; } };
        } };
      const scene = SC.createScene({ ui, pack, text, ctl, viewSide: 0, textSpeed: 'fast', trainer: 'B', playerName: 'A', anim: animOn(), animator: wrapped, sysClock: (cpu) => cpu.icount / 1000, ...sceneOpts });
      ctl.start(); scene.begin(); if (scene.mode === 'steps') scene.tick();
      const recOf = new Map(), runs = [], between = new Set(); let open = null;
      for (let n = 1; n <= maxTicks; n++) {
        const m = scene.mode;
        if (m === 'preview') { const p = scene.S.preview; if (p.picks.length < p.pick) { scene.press('a'); if (scene.mode === 'preview') scene.press('down'); } else scene.press('a'); }
        else if (m !== 'steps' && n % 3 === 0) scene.press('a');
        scene.tick();
        const v = scene.view();
        if (v.fxSys && v.fx && cur && v.fx.id.endsWith(':' + cur.id)) {
          if (!open || open.run !== cur.run) { open = { id: cur.id, run: cur.run, ctx: cur.c, recs: [], hs: [] }; runs.push(open); }
          const bg = cur.run.draw(null, { layers: 0x08 }), h = fnv32(bg);
          if (!recOf.has(h)) { const b = best(bg), s33 = score(bg, pic33) * 100; recOf.set(h, Math.max(b[1], s33) < 50 ? -1 : s33 > b[1] ? 33 : b[0]); }
          if (recOf.get(h) >= 0) open.recs.push(recOf.get(h));
          if (!open.hs.includes(h)) open.hs.push(h);
        } else {
          if (open && until(runs)) break;
          open = null;
          if (!v.fx && !v.blank && (!v.screen || v.screen === 'battle')) between.add(v.env);
        }
      }
      for (const h of handles) { try { h.dispose(); } catch (_e) { /* a finished run */ } }
      return { foe: scene.trainerInfo().foeTrainer, runs, between: [...between], ctxs: ctxs.map((x) => ({ id: x.id, env: x.c.environment, fixed: x.c.environmentFixed, foe: x.c.foe && x.c.foe.species })) };
    };
    // a fight holds `want` from the opening to the end: the opening shows it (at least 10 frames), every run after it too (at least one frame each, none of another record), the scene between the
    // runs too, and every ctx carries the terrain with environmentFixed = want
    const holds = (r, want, terrain) => !!r.runs.length && r.runs[0].id === 1 && r.runs[0].recs.length >= 10 && r.runs.every((x) => x.recs.length >= 1 && x.recs.every((e) => e === want)) && J(r.between) === J([want])
      && r.ctxs.length >= 2 && r.ctxs.every((x) => x.env === terrain && x.fixed === want);
    const shown = (r) => J({ foe: [r.foe, clsOf(r.foe)], runs: r.runs.map((x) => x.id + ':' + [...new Set(x.recs)].join('/') + '#' + x.recs.length), between: r.between, ctxs: [...new Set(r.ctxs.map((x) => x.id + '/' + x.env + '/' + x.fixed))] });
    const played = (pred) => (runs) => runs.some((x, k) => k > 0 && pred(x));
    const firstEvent = played((x) => x.id >= 2 && x.id <= 9);
    // E5 (L1): a CPU battle built as the page builds it (parseBattleQuery / resolveBattle, then the page's own statements with the profile's battleBg), to the foe's first send-out (a mutant run: its first event)
    const cpuFight = async (seed, level, chosen, until, maxTicks) => {
      const q = BOE.parseBattleQuery('?seed=' + seed + '&format=3v3&cpu=' + level), r = await BOE.resolveBattle(pack, q.params), spec = r.spec;
      const opts = pageOpts('cpu', { bytes: rom, shown: { name: 'A', back: null, env: chosen }, spec, towerFight: null });
      if (opts.error) return { foe: 0, runs: [], between: [], ctxs: [], seed: spec.seed, error: opts.error };
      const ctl = MC.createMatchController({ pack, ruleset: spec.ruleset, teams: spec.teams, seed: spec.seed, pick: spec.pick, lead: spec.lead, freeSwitch: true, names: spec.names, sides: spec.sides, validate: spec.validate });
      return Object.assign(fight(ctl, opts, o.quiet ? firstEvent : until, o.quiet ? 4000 : maxTicks), { seed: spec.seed });
    };
    let cseed = 1; while (clsOf(AS.pickTrainer(choices, 'normal', cseed)) !== 32) cseed++;           // a CPU battle at the default level whose foe is a Leader
    let hseed = 1; while (clsOf(AS.pickTrainer(choices, 'hard', hseed)) !== 38) hseed++;             // ... and a Hard one whose foe is a Champion
    const foeSendout = played((x) => x.id === 8);
    const held = await cpuFight(cseed, 'normal', X, foeSendout, 9000), rc = await cpuFight(cseed, 'normal', null, foeSendout, 9000);
    t('E5 bg-scene-cpu: a CPU battle (Normal, seed ' + cseed + ', a Leader foe) built by the page with BATTLE BACKGROUND ' + X + ' shows ' + X + ' from the opening to ' + (o.quiet ? 'the first event' : 'the foe\'s first send-out') + ' (every BG3 frame of every run, the scene between them, every ctx held); with none chosen ("THE BATTLE CHOOSES") the ROM\'s Leader background, 12, the whole way on the seed\'s terrain (' + (rc.seed % 9) + ')',
      clsOf(held.foe) === 32 && holds(held, X, X) && (o.quiet || held.runs.some((x) => x.id === 8)) && held.runs.some((x) => x.id !== 1) && clsOf(rc.foe) === 32 && holds(rc, 12, rc.seed % 9) && rc.runs.length === held.runs.length,
      J({ held: shown(held), none: shown(rc), err: held.error || rc.error }));
    if (!o.quiet) {
      const hc = await cpuFight(hseed, 'hard', null, foeSendout, 9000);
      t('E5 bg-scene-cpu: a Hard CPU battle (seed ' + hseed + ', a Champion foe) with none chosen shows the ROM\'s Champion background, 19, from the opening to the foe\'s first send-out',
        clsOf(hc.foe) === 38 && holds(hc, 19, hc.seed % 9) && hc.runs.some((x) => x.id === 8), shown(hc));
      // the second review's battle: Normal, seed 181: a Leader that sends a Groudon; on e0d2014e every hit beside it drew record 33
      const isG = (sp) => sp === 383 || sp === 955;
      const gHit = played((x) => (x.id === 6 || x.id === 7) && isG(x.ctx.foe && x.ctx.foe.species));
      const gf = await cpuFight(181, 'normal', X, gHit, 6000);
      t('E5 bg-scene-cpu: a CPU battle whose foe sends a Groudon (Normal, seed 181) with BATTLE BACKGROUND ' + X + ' shows ' + X + ' in every hit beside the Groudon too (it drew record 33)',
        holds(gf, X, X) && gHit(gf.runs), shown(gf));
    }
    // E6 (L2): two pages of ONE online battle, their options built by the page's own createScene({ ... }) of mountOnlineScene (the match's seed; foeTrainer = foeTrainerFor(the other player's
    // figure)): page A's opponent shows a figure of another class, page B's a Leader picture, page B2's a Champion picture. Both players see the same background from the opening to the first
    // send-out of the other player's Pokemon (a mutant run: the first event): the openings draw the same BG3 frames, and every run, the scene between them and every ctx hold the seed's pick
    const fronts = M.TF.frontChoices(rom), picOf = (pred) => (fronts.find((c) => pred(clsOf(c.trainerId))) || {}).pic;
    const leaderPic = picOf((c) => c === 32), champPic = picOf((c) => c === 38), otherPic = picOf((c) => c !== 32 && c !== 38);
    const oseed = 4242, oenv = oseed % 9;
    const pg = (side, fig) => {
      const tA = MC.randomTeam(pack, oseed * 1000 + 1, 6), tB = MC.randomTeam(pack, oseed * 1000 + 2, 6);
      const ctl = MC.createMatchController({ pack, teams: [tA.recs, tB.recs], seed: oseed, pick: 0, names: ['A', 'B'], sides: [{ kind: 'cpu', level: 'normal', seed: 11 }, { kind: 'cpu', level: 'normal', seed: 22 }] });
      const opts = pageOpts('online', { info: { seed: oseed, mySide: side, oppName: side ? 'A' : 'B', oppFig: fig }, shownMe: { name: side ? 'B' : 'A', back: null }, foeTr: BOE.foeTrainerFor(rom, fig), c: { netMeta: { meta: [tA.meta, tB.meta] } } });
      if (opts.error) return { foe: 0, runs: [], between: [], ctxs: [], error: opts.error };
      return fight(ctl, opts, o.quiet ? firstEvent : foeSendout, o.quiet ? 4000 : 16000);
    };
    const openFrames = (r) => J(r.runs.length ? r.runs[0].hs : null);
    const pA = pg(0, otherPic), pB = pg(1, leaderPic), pB2 = pg(1, champPic);
    t('E6 bg-online-both: an online battle built by the page where one player\'s figure is a Leader picture (' + leaderPic + ') or a Champion picture (' + champPic + '): both players see the seed\'s background (' + oenv + ') from the opening to ' + (o.quiet ? 'the first event' : 'the other player\'s first send-out') + ', never 12 / 19, and the three openings draw the same BG3 frames',
      clsOf(pB.foe) === 32 && clsOf(pB2.foe) === 38 && clsOf(pA.foe) !== 32 && clsOf(pA.foe) !== 38 && [pA, pB, pB2].every((r) => holds(r, oenv, oenv) && (o.quiet || r.runs.some((x) => x.id === 8))) && openFrames(pA) === openFrames(pB) && openFrames(pA) === openFrames(pB2),
      J({ open: [openFrames(pA) === openFrames(pB), openFrames(pA) === openFrames(pB2)], A: shown(pA), B: shown(pB), B2: shown(pB2), err: pA.error || pB.error || pB2.error }));
  }
  return f;
}

/* =================================================================================================== run */
const t0 = Date.now();
const real = await loadStack(JS);
const realFails = await suite(real);
for (const x of realFails) ok(false, 'real tree: ' + x);
pass += realFails.total - realFails.length;          // (each named check that held on the real tree counts as one pass)
ok(realFails.length === 0 && realFails.total === 42, '1. every check passes on the real tree (' + (realFails.total - realFails.length) + ' of ' + realFails.total + ')');

/* ---- D. mutants ---- */
const MUTANTS = [
  ['battle_boot.js', 'battle-background: any number is handed over, past the ROM\'s table too', '  return Number.isInteger(e) && e >= 0 && e < ENV_COUNT ? e : null;', '  return Number.isInteger(e) ? e : null;', 'A5 battle-background'],
  ['battle_boot.js', 'battle-background: the card is never read (always the battle\'s own pick)', '  const e = cardOf(profile).battleBg;', '  const e = null;', 'A5 battle-background'],
  ['battle_boot.js', 'name-fallback: an empty name is shown as empty (no "You")', "return { name: n || 'You',", 'return { name: n,', 'A1 name-fallback'],
  ['battle_boot.js', 'name: a long name is not cut', '.trim().slice(0, TRAINER_NAME_MAX).trim()', '.trim()', 'A1 name: a name longer'],
  ['battle_boot.js', 'back-mapping: any back figure is handed over, drawable or not', '&& Array.isArray(backs) && backs.includes(b) ? b : null', '? b : null', 'A2 back-mapping: a figure the ROM cannot draw'],
  ['battle_boot.js', 'back-mapping: the card is never read (always the ROM default)', 'const b = cardOf(profile).back;', 'const b = null;', 'A2 back-mapping: the card'],
  ['battle_boot.js', 'foe-figure: the opponent\'s figure is never mapped to a ROM trainer', 'return Number.isInteger(fig) ? trainerForFront(rom, fig) : 0;', 'return 0;', 'A3 foe-figure: an opponent'],
  ['battle_boot.js', 'foe-figure: the picture index itself is handed over as a trainer id', 'return Number.isInteger(fig) ? trainerForFront(rom, fig) : 0;', 'return Number.isInteger(fig) ? fig : 0;', 'A3 foe-figure'],
  ['trainer_figures.js', 'back-choices: stays the two genders', '  if (!frontChoices(rom).length) return [0, 1];\n', '  return [0, 1];\n', 'A4 back-choices: on this ROM'],
  ['trainer_figures.js', 'back-choices: an unmeasured ROM gets every index too', '  if (!frontChoices(rom).length) return [0, 1];\n', '', 'A4 back-choices: a ROM this was not measured on'],
  ['trainer_figures.js', 'back-choices: the palette variants are not offered', "      BACK_VARIANTS.forEach((e, k) => { if (e[0] === p && backFigure(rom, TRAINER_BACK_COUNT + k)) out.push(TRAINER_BACK_COUNT + k); });\n", '', 'A4 back-choices: on this ROM'],
  ['trainer_figures.js', 'back-choices: the variants come after all eight pictures, not each after its own', "      BACK_VARIANTS.forEach((e, k) => { if (e[0] === p && backFigure(rom, TRAINER_BACK_COUNT + k)) out.push(TRAINER_BACK_COUNT + k); });\n    }\n", "    }\n    BACK_VARIANTS.forEach((e, k) => { if (backFigure(rom, TRAINER_BACK_COUNT + k)) out.push(TRAINER_BACK_COUNT + k); });\n", 'A4 back-choices: on this ROM'],
  ['trainer_figures.js', 'variant-decode: a front-table palette is read from the picture pointer (+4), not the palette pointer (+12)', 'count: TRAINER_FRONT_COUNT, at: 12 }', 'count: TRAINER_FRONT_COUNT, at: 4 }', 'V2 variant-decode'],
  ['trainer_figures.js', 'old-backs: a table entry is patched like a variant (its palette pointer is re-read)', "return palOk(rom, palette) ? { index, picture: index, kind: 'table', palette, source: 'back', sourceIndex: index, patch: null } : null;", "return palOk(rom, palette) ? { index, picture: index, kind: 'table', palette, source: 'back', sourceIndex: index, patch: { at: 0, value: palette } } : null;", 'V1 old-backs'],
  ['trainer_figures.js', 'variant-rule: a variant dropped by eye is listed after all', "  [5, 'front', 46], [5, 'front', 88],\n", "  [5, 'front', 46], [5, 'front', 88], [0, 'front', 81],\n", 'V3 variant-rule'],
  ['trainer_figures.js', 'back-labels: a variant is labelled with its index, not its picture and letter', "  return String(picture + 1) + String.fromCharCode(66 + n);", '  return String(index + 1);', 'V4 back-labels'],
  ['battle_sys.js', 'rom-back: only F is written (the byte is 0 or 1, the old rule)', "const fig = backFigure(rom, ctx.gender === 'F' ? 1 : ctx.gender);", "const fig = backFigure(rom, ctx.gender === 'F' || ctx.gender === 1 ? 1 : 0);", 'B1 rom-back'],
  ['battle_sys.js', 'rom-back: an index past the back figures is written as it is', 'mem.write8(SYS.sb2 + 8, fig ? fig.picture : 0);', 'mem.write8(SYS.sb2 + 8, fig ? fig.picture : Number.isInteger(ctx.gender) ? ctx.gender & 255 : 0);', 'B3 rom-back: an index outside'],
  ['battle_sys.js', 'rom-back: a variant is drawn in its picture\'s own palette (the palette pointer is not re-read)', 'const words = fig && fig.patch ? [[fig.patch.at, fig.patch.value]] : [];', 'const words = [];', 'B1 rom-back'],
  ['battle_sys.js', 'rom-back: a variant\'s palette stays for the runs after it (never cleared)', 'mem.romWords = words.length ? new Map(words) : null;', 'if (words.length) mem.romWords = new Map(words);', 'B6 rom-back-reuse'],
  ['battle_sys.js', 'rom-back-cache: a variant shares its picture\'s cached battle state', "\n      + (m.romWords ? JSON.stringify([...m.romWords]) : '');", ';', 'B5 rom-back-cache'],
  ['anim_ram.js', 'rom-back: the ROM-word overlay is never read', '        if (this.romPages[o >>> 12] !== 0) { const w = this._romWords.get(o); if (w !== undefined) return w; }\n', '', 'B1 rom-back'],
  ['anim_ram.js', 'bg-holds: a 16-bit read (a THUMB instruction fetch) does not see the ROM-word overlay', '        if (this.romPages[o >>> 12] !== 0) { const w = this._romWords.get(o & ~3); if (w !== undefined) return (o & 2) ? w >>> 16 : w & 0xffff; }\n', '', 'E1 bg-holds'],
  ['anim_ram.js', 'bg-overlay: an 8-bit read does not see the ROM-word overlay', '        if (this.romPages[o >>> 12] !== 0) { const w = this._romWords.get(o & ~3); if (w !== undefined) return (w >>> ((o & 3) << 3)) & 255; }\n', '', 'E7 bg-overlay'],
  ['anim_ram.js', 'bg-overlay: romWords = null leaves the old words flagged and read (the setter never clears)', '    if (this._romWords !== null) for (const o of this._romWords.keys()) this.romPages[(o & this.romMask) >>> 12] = 0;\n    this._romWords = m instanceof Map && m.size > 0 ? m : null;', '    if (m instanceof Map && m.size > 0) this._romWords = m;', 'E7 bg-overlay'],
  ['anim_ram.js', 'bg-holds: an overlay word\'s page is never flagged (the overlay is set but never read)', '    if (this._romWords !== null) for (const o of this._romWords.keys()) this.romPages[(o & this.romMask) >>> 12] = 1;\n', '', 'E1 bg-holds'],
  ['battle_sys.js', 'bg-holds: the held environment is never put in the overlay', '    if (fixedEnv) words.push(...fixedEnv);\n', '', 'E1 bg-holds'],
  ['battle_sys.js', 'bg-holds: the first pass (only the Leader / Champion answers read as the record): a Groudon foe still draws record 33', '  return [[ENV_CODE.entry & 0x01ffffff, ((0x4770 << 16) | 0x2000 | record) >>> 0]];', '  return [0x0805ae0e, 0x0805ad8a].map((a) => { const o = a & 0x01ffffff, w = o & ~3, sh = (o & 2) << 3; return [w, ((u32(rom, w) & ~(0xffff << sh)) | ((0x2000 | record) << sh)) >>> 0]; });', 'E8 bg-groudon'],
  ['battle_sys.js', 'bg-rom-choice: every battle holds its environment (THE BATTLE CHOOSES loses the ROM\'s Leader / Champion backgrounds)', '    const held = ctx.environmentFixed === true ? eng.environment : Number.isInteger(ctx.environmentFixed) ? ctx.environmentFixed : null;', '    const held = eng.environment;', 'E2 bg-rom-choice'],
  ['battle_sys.js', 'bg-held-record: a record given as an integer is not held (only true is)', '? eng.environment : Number.isInteger(ctx.environmentFixed) ? ctx.environmentFixed : null;', '? eng.environment : null;', 'E5 bg-scene-cpu'],
  ['battle_sys.js', 'bg-held-record: a record given as an integer holds the terrain instead', '? eng.environment : Number.isInteger(ctx.environmentFixed) ? ctx.environmentFixed : null;', '? eng.environment : Number.isInteger(ctx.environmentFixed) ? eng.environment : null;', 'E2 bg-rom-choice'],
  ['anim_sys.js', 'bg-word: no guard (any ROM gets the word, whatever its code)', '  return ENV_HALFWORDS.every(([a, h]) => { const o = a & 0x01ffffff; return (rom[o] | (rom[o + 1] << 8)) === h; });', '  return true;', 'E0 bg-word'],
  ['anim_sys.js', 'bg-mirror: a Champion is not recognised (only a Leader has its own background)', ' : cls === imm(ENV_CODE.championCmp) ? imm(ENV_CODE.champion) : terrain;', ' : terrain;', 'E9 bg-mirror'],
  ['anim_sys.js', 'bg-mirror: the class is read from the other trainer table (bank 0, 0x48934c)', '  const cls = rom[TRAINERS.offset + trainer * TRAINERS.stride + TRAINERS.classAt]', '  const cls = rom[0x48934c + trainer * TRAINERS.stride + TRAINERS.classAt]', 'E9 bg-mirror'],
  ['scene.js', 'bg-scene: the opening is handed over without environmentFixed', 'envFixed ? { environmentFixed: bgRecord() } : {}, opts.sysClock', '{}, opts.sysClock', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: the opening\'s pre-roll of the first events is handed over without environmentFixed', '        if (envFixed) wctx.environmentFixed = bgRecord();\n', '', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: the events (hits, faints, send-outs, recalls) are handed over without environmentFixed', '    if (envFixed) ctx.environmentFixed = bgRecord();\n', '', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: the events are handed `true` (the terrain), not the battle\'s record', '    if (envFixed) ctx.environmentFixed = bgRecord();\n', '    if (envFixed) ctx.environmentFixed = true;\n', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: between the runs the scene draws the terrain, not the battle\'s record', '    const v = { env: bgRecord(), foe:', '    const v = { env: opts.env | 0, foe:', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: THE BATTLE CHOOSES is never asked (opts.envOf ignored: the seed\'s pick against a Leader too)', 'if (envFixed && typeof opts.envOf === \'function\') {', 'if (false) {', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: THE BATTLE CHOOSES is asked about no trainer (0), not the foe of the runs', 'const r = opts.envOf(runTrainer());', 'const r = opts.envOf(0);', 'E5 bg-scene-cpu'],
  ['battle_boot.js', 'bg-page: a CPU battle\'s chosen background is not held', '  if (!online && Number.isInteger(chosen)) return { env: chosen, envFixed: true };', '  if (!online && Number.isInteger(chosen)) return { env: chosen, envFixed: false };', 'E5 bg-scene-cpu'],
  ['battle_boot.js', 'bg-page: an online battle\'s background is not held', '  if (online || !rom) return { env, envFixed: true };', '  if (online || !rom) return { env, envFixed: !online };', 'E6 bg-online-both'],
  ['battle_boot.js', 'bg-page: none chosen holds the seed\'s pick (no ROM pick for the foe: a Leader battle loses its own background)', '  return { env, envFixed: true, envOf: (trainer) => trainerEnvironment(rom, trainer, env) };', '  return { env, envFixed: true };', 'E4 bg-page'],
  ['battle_boot.js', 'bg-page-call (L2): the online scene is built as before c3d06fb9 was fixed (env: info.seed % 9, nothing held)', '...battleBackground(null, info.seed, true), textSpeed', 'env: info.seed % 9, textSpeed', 'E6 bg-online-both'],
  ['battle_boot.js', 'bg-page-call (L1): the CPU scene\'s background line is dropped (the env of the options literal alone, nothing held)', '      Object.assign(sceneOpts, battleBackground(shown.env, spec.seed, false, bytes));\n', '', 'E5 bg-scene-cpu'],
  ['battle_boot.js', 'bg-page-call: the CPU scene is not given the ROM (none chosen holds the seed\'s pick against a Leader)', 'battleBackground(shown.env, spec.seed, false, bytes)', 'battleBackground(shown.env, spec.seed, false)', 'E5 bg-scene-cpu'],
  ['battle_boot.js', 'bg-page: an online battle takes this player\'s own chosen background (the two screens differ)', '  if (!online && Number.isInteger(chosen)) return', '  if (Number.isInteger(chosen)) return', 'E4 bg-page'],
  ['scene.js', 'name-result: the result screen labels the player YOU whatever the name', "mineLabel: playerName.toUpperCase(), foeLabel: trainer.toUpperCase(), ...(r.recap", "mineLabel: 'YOU', foeLabel: trainer.toUpperCase(), ...(r.recap", 'C2 name-result'],
  ['scene.js', 'name-recap: the recap labels the player YOU whatever the name', "mineLabel: playerName.toUpperCase(), foeLabel: trainer.toUpperCase() });", "mineLabel: 'YOU', foeLabel: trainer.toUpperCase() });", 'C3 name-recap: the recap the scene builds'],
  ['scene.js', 'name-fallback: the scene\'s own default name is gone', "const playerName = opts.playerName || 'You';", "const playerName = opts.playerName || '';", 'C4 name-fallback'],
];
let mutantFail = 0;
if (process.env.ARENA_SKIP_MUTANTS !== '1') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-trainer-mut-'));
  try {
    const twinDir = path.join(tmp, 'twin'); fs.cpSync(JS, twinDir, { recursive: true });
    const twinFails = await suite(await loadStack(twinDir, '?twin'), { quiet: true });
    ok(twinFails.length === 0, '2. the unmutated twin (a copied tree) is quiet', twinFails.slice(0, 3).join(' | '));
    for (let i = 0; i < MUTANTS.length; i++) {
      const [file, name, from, to, expect] = MUTANTS[i];
      const dir = path.join(tmp, 'm' + i); fs.cpSync(JS, dir, { recursive: true });
      const p = path.join(dir, file), src = fs.readFileSync(p, 'utf8');
      if (src.split(from).length !== 2) { ok(false, '3. mutant "' + name + '": its snippet is not in ' + file + ' exactly once (the mutant is broken)'); mutantFail++; continue; }
      fs.writeFileSync(p, src.replace(from, () => to));
      let fails;
      try { fails = await suite(await loadStack(dir, '?m' + i), { quiet: true }); } catch (e) { fails = ['threw: ' + String(e && e.message ? e.message : e).slice(0, 100)]; }
      const named = fails.filter((x) => x.startsWith(expect));
      ok(named.length > 0, '3. mutant killed by its named check: ' + file + ' / ' + name + ' -> "' + expect + '"', fails.length ? 'it tripped only: ' + fails.slice(0, 2).join(' | ') : 'survived');
      if (!named.length) mutantFail++;
    }
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_e) { /* ignore */ } }
  console.log('mutants: ' + (MUTANTS.length - mutantFail) + '/' + MUTANTS.length + ' killed by their named check');
}
console.log('\nbattle trainer: ' + pass + ' passed, ' + fail + ' failed (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
if (fail) { console.log('FAILURES:\n  ' + failures.join('\n  ')); process.exit(1); }
