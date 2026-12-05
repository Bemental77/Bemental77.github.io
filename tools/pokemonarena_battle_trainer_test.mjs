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
//   E  THE BACKGROUND HOLDS (review findings L1 / L2)  the ROM's GetBattleEnvironment answers a Leader foe with record 12 and a Champion with 19 whatever the environment: battle_sys.js
//                           fixedEnvironmentWords makes those two answers read as the chosen record (E0); the ROM's own opening / send-out / recall then draw BG3 frame for frame as for a foe of
//                           another class (E1), the ROM's choice stays when nothing is held (E2), the cache keeps the two apart (E3); the page holds a chosen CPU background and every online one
//                           (battle_boot.js battleBackground, E4); a CPU battle's scene against a Leader opens on the chosen background (E5); two pages of one online battle, one figure a Leader /
//                           Champion picture, open on the same BG3 frames (E6); the overlay itself, every read size (anim_ram.js romWords, E7).
//   D  MUTANTS              one-snippet defects of battle_boot.js / trainer_figures.js / battle_sys.js / anim_ram.js / scene.js (in a temp copy of the module tree), each of which must trip a NAMED check.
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

  /* ---- E. THE BACKGROUND HOLDS (review findings L1 / L2): the ROM's GetBattleEnvironment answers a Leader foe with record 12 and a Champion with 19 (battle_sys.js fixedEnvironmentWords) ---- */
  {
    const { AS, MA, BS, BO: BOE, SC, MC, B, T, BT } = M;
    const ui = B.createBattleUi(rom);
    const clsOf = (id) => rom[0x497FBC + id * 52 + 28];          // anim_sys.js TRAINERS: gTrainers at 0x497FBC, 52 bytes a trainer, the class at +28
    const choices = AS.trainerChoices(rom);
    const LEADER = choices.normal.find((id) => clsOf(id) === 32), CHAMP = choices.hard.find((id) => clsOf(id) === 38), OTHER = choices.normal.find((id) => clsOf(id) !== 32 && clsOf(id) !== 38);
    const fnv32 = (a) => { let h = 0x811c9dc5; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) >>> 0; return h; };
    // the share of rows 0..111 (above the text box) whose pixels equal environment record i's picture (battle_ui.js envBackground, 5 bits a channel), and the record it equals best
    const score = (a, b) => { let same = 0; for (let y = 0; y < 112; y++) for (let x = 0; x < 240; x++) { const p = (y * 240 + x) * 4; if ((a[p] >> 3) === (b[p] >> 3) && (a[p + 1] >> 3) === (b[p + 1] >> 3) && (a[p + 2] >> 3) === (b[p + 2] >> 3)) same++; } return same / (112 * 240); };
    const best = (bg) => { let bi = -1, bs = -1; for (let i = 0; i < B.ENV_COUNT; i++) { const s = score(bg, ui.env(i).rgba); if (s > bs) { bs = s; bi = i; } } return [bi, Math.round(bs * 100)]; };
    const X = 3;          // the chosen background of the checks below (the finding's example)
    // E0: the two ROM words
    const W = typeof BS.fixedEnvironmentWords === 'function' ? BS.fixedEnvironmentWords : () => null;
    const romWord = (o) => (rom[o] | (rom[o + 1] << 8) | (rom[o + 2] << 16) | (rom[o + 3] << 24)) >>> 0;
    const wordsOk = (env) => { const w = W(rom, env); return Array.isArray(w) && w.length === 2 && J(w.map((e) => e[0])) === J([0x5ae0c, 0x5ad88]) && w.every(([o, v]) => (v & 0xffff) === (romWord(o) & 0xffff) && (v >>> 16) === (0x2000 | env)); };
    t('E0 bg-words: GetBattleEnvironment\'s Leader / Champion answers (ROM 0x0805ae0e `mov r0, #12`, 0x0805ad8a `mov r0, #19`) read as `mov r0, #env` for env 0, ' + X + ' and 22 (the other halfword of each word is the ROM\'s); no words for -1, 256, 2.5, \'3\' or a ROM without that code',
      (romWord(0x5ae0c) >>> 16) === 0x200c && (romWord(0x5ad88) >>> 16) === 0x2013 && wordsOk(0) && wordsOk(X) && wordsOk(22) && [-1, 256, 2.5, '3'].every((e) => W(rom, e) === null) && W(new Uint8Array(0x60000), X) === null, J(W(rom, X)));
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
    // E1 / E2 / E3: the ROM's own runs, BG3 alone, every frame (the opening without keys: 240 frames; the events to their end)
    const an = await MA.createMoveAnimator({ rom });
    const bgRun = (anim, id, trainer, env, fixed) => {
      const run = anim.start('system', id, { foe: { species: 19, level: 5 }, player: { species: 4, level: 5 }, seed: 5, maxFrames: id === 1 ? 240 : 600, environment: env, trainer, ...(id === 1 ? { keys: null } : {}), ...(fixed ? { environmentFixed: true } : {}) });
      const seq = []; let last = null;
      while (!run.done) { run.step(); last = Uint8Array.from(run.draw(null, { layers: 0x08 })); seq.push(fnv32(last)); }
      if (typeof run.dispose === 'function') run.dispose();
      return { seq: seq.join(','), n: seq.length, end: best(last) };
    };
    const IDS = [1, 8, 9];
    const ctrl = IDS.map((id) => bgRun(an, id, OTHER, X, true));
    const lead = IDS.map((id) => bgRun(an, id, LEADER, X, true)), champ = IDS.map((id) => bgRun(an, id, CHAMP, X, true));
    t('E1 bg-holds: with ctx.environmentFixed the ROM\'s opening (1), the foe\'s send-out (8) and its recall (9) against a Leader (trainer ' + LEADER + ', class ' + clsOf(LEADER) + ') and a Champion (' + CHAMP + ', class ' + clsOf(CHAMP) + ') draw BG3 frame for frame as against a foe of another class (' + OTHER + ', class ' + clsOf(OTHER) + '), ending on record ' + X,
      clsOf(LEADER) === 32 && clsOf(CHAMP) === 38 && ctrl.every((r) => r.end[0] === X && r.end[1] >= 90 && r.n > 20) && IDS.every((_id, k) => lead[k].seq === ctrl[k].seq && champ[k].seq === ctrl[k].seq),
      J({ ctrl: ctrl.map((r) => [r.n, r.end]), lead: lead.map((r, k) => [r.n, r.end, r.seq === ctrl[k].seq]), champ: champ.map((r, k) => [r.n, r.end, r.seq === ctrl[k].seq]) }));
    const own = [bgRun(an, 1, LEADER, X, false), bgRun(an, 8, LEADER, X, false), bgRun(an, 1, CHAMP, X, false), bgRun(an, 8, CHAMP, X, false), bgRun(an, 1, OTHER, X, false)];
    t('E2 bg-rom-choice: without ctx.environmentFixed ("THE BATTLE CHOOSES") the ROM\'s own choice stays: a Leader\'s opening and send-out end on record 12, a Champion\'s on 19, another class\'s on the environment (' + X + ')',
      own[0].end[0] === 12 && own[1].end[0] === 12 && own[2].end[0] === 19 && own[3].end[0] === 19 && own[4].end[0] === X && own.every((r) => r.end[1] >= 90) && own[4].seq === ctrl[0].seq, J(own.map((r) => [r.n, r.end])));
    const anC = await MA.createMoveAnimator({ rom }), one = await MA.createMoveAnimator({ rom, systemEngines: 1 });
    const c1 = bgRun(anC, 8, LEADER, X, false), c2 = bgRun(anC, 8, LEADER, X, true), c3 = bgRun(anC, 8, LEADER, X, true);
    const o1 = bgRun(one, 8, LEADER, X, true), o2 = bgRun(one, 8, LEADER, X, false);
    t('E3 bg-cache: the battle-state cache keeps a held background apart from the ROM\'s choice (a Leader\'s send-out: the ROM\'s choice, then held twice: 12, ' + X + ', ' + X + ', two misses then a hit), and on ONE engine a held run leaves nothing for the next (held, then not: ' + X + ', 12)',
      c1.end[0] === 12 && c2.end[0] === X && c3.end[0] === X && c3.seq === c2.seq && anC.system.cacheMisses === 2 && anC.system.cacheHits === 1 && o1.end[0] === X && o2.end[0] === 12, J([c1.end, c2.end, c3.end, anC.system.cacheMisses, anC.system.cacheHits, o1.end, o2.end]));
    // E4: the page's choice (battle_boot.js battleBackground; before it the page passed env alone: `shown.env !== null ? shown.env : spec.seed % 9`, and online `info.seed % 9`)
    const bgOf = typeof BOE.battleBackground === 'function' ? BOE.battleBackground : (c, s, on) => ({ env: !on && Number.isInteger(c) ? c : s % 9 });
    t('E4 bg-page: a CPU battle holds the chosen background (0, ' + X + ', 22); one with none chosen takes the seed\'s pick and leaves the ROM its choice; an online battle takes the seed\'s pick and HOLDS it, whatever this player chose',
      typeof BOE.battleBackground === 'function' && [0, X, 22].every((e) => J(bgOf(e, 1000)) === J({ env: e, envFixed: true })) && J(bgOf(null, 1000)) === J({ env: 1000 % 9, envFixed: false })
      && J(bgOf(null, 4242, true)) === J({ env: 4242 % 9, envFixed: true }) && [0, 7, 22].every((e) => e !== 4242 % 9 && J(bgOf(e, 4242, true)) === J({ env: 4242 % 9, envFixed: true })),
      J([bgOf(X, 1000), bgOf(null, 1000), bgOf(null, 4242, true), bgOf(7, 4242, true)]));          // (a chosen background other than the seed's pick: 4242 % 9 is 3, the same as X)
    // E5 / E6: the scene the page builds, with the ROM animator: the opening's BG3 every tick it is on screen (its distinct frames, in order), and every system ctx the scene hands over
    const pack = T.loadPack(rom, { verify: 'header', dexText: false }), text = BT.loadBattleText(rom, manifest);
    const animOn = () => { const c = { on: true, speed: 1, skip: false }; return { get: () => Object.assign({}, c), set(p) { Object.assign(c, p); return Object.assign({}, c); } }; };
    const opening = (seed, viewSide, sceneOpts, untilEvent) => {
      const ctxs = [], handles = []; let cur = null;
      const wrapped = { available: (k, i) => an.available(k, i),
        start: (k, i, c) => { const r = an.start(k, i, c); if (k === 'system') { ctxs.push({ id: i, c }); cur = r; handles.push(r); } return r; },
        prepare: (k, i, c) => {
          const h = an.prepare(k, i, c); if (k !== 'system') return h;
          ctxs.push({ id: i, c }); handles.push(h);
          return { advance: (ms) => h.advance(ms), begin: () => { cur = h.begin(); return cur; }, dispose: () => h.dispose(), get ready() { return h.ready; }, get phase() { return h.phase; }, get error() { return h.error; }, get profile() { return h.profile; }, get cache() { return h.cache; } };
        } };
      const tA = MC.randomTeam(pack, seed * 1000 + 1, 6), tB = MC.randomTeam(pack, seed * 1000 + 2, 6);
      const ctl = MC.createMatchController({ pack, teams: [tA.recs, tB.recs], seed, pick: 0, names: ['A', 'B'], sides: [{ kind: 'cpu', level: 'normal', seed: 11 }, { kind: 'cpu', level: 'normal', seed: 22 }] });
      const scene = SC.createScene({ ui, pack, text, ctl, viewSide, textSpeed: 'fast', meta: [tA.meta, tB.meta], trainer: viewSide ? 'A' : 'B', playerName: viewSide ? 'B' : 'A', trainerChoices: choices, cpuLevel: 'normal', anim: animOn(), animator: wrapped, animSeed: seed, sysClock: (cpu) => cpu.icount / 1000, ...sceneOpts });
      ctl.start(); scene.begin(); if (scene.mode === 'steps') scene.tick();
      const frames = [], seen = new Set(); let state = 0;
      for (let n = 0; n < 6000 && state < 2; n++) {
        scene.tick();
        const c = scene.S.cur; if (scene.mode === 'steps' && c && c.t === 'text') scene.press('a');
        const v = scene.view(), open = !!(v.fxSys && v.fx && v.fx.id === 'system:1' && cur);
        if (open) { state = 1; const bg = Uint8Array.from(cur.draw(null, { layers: 0x08 })); const h = fnv32(bg); if (!seen.has(h)) { seen.add(h); frames.push({ h, b: best(bg) }); } }
        else if (state === 1 && (!untilEvent || ctxs.some((x) => x.id >= 2 && x.id <= 9))) state = 2;
      }
      for (const h of handles) { try { h.dispose(); } catch (_e) { /* a finished run */ } }
      const settled = frames.filter((x) => x.b[1] >= 50).map((x) => x.b[0]);
      return { foe: scene.trainerInfo().foeTrainer, frames, list: frames.map((x) => x.h).join(','), settled, ctxs: ctxs.map((x) => ({ id: x.id, env: x.c.environment, fixed: x.c.environmentFixed })) };
    };
    let cseed = 1; while (clsOf(AS.pickTrainer(choices, 'normal', cseed)) !== 32) cseed++;           // a CPU battle at the default level whose foe is a Leader
    const held = opening(cseed, 0, bgOf(X, cseed), true), rc = opening(cseed, 0, bgOf(null, cseed), false);
    t('E5 bg-scene-cpu: a CPU battle (Normal, seed ' + cseed + ', a Leader foe) with BATTLE BACKGROUND ' + X + ': the opening shows record ' + X + ', never 12, and the opening, its pre-roll and the first event are all handed over held; with none chosen the ROM\'s Leader background (12) stays and nothing is held',
      clsOf(held.foe) === 32 && held.settled.length >= 10 && held.settled.every((e) => e === X) && held.ctxs.some((x) => x.id === 'battle') && held.ctxs.some((x) => x.id >= 2 && x.id <= 9) && held.ctxs.every((x) => x.env === X && x.fixed === true)
      && rc.settled.length >= 10 && rc.settled.every((e) => e === 12) && rc.ctxs.length >= 2 && rc.ctxs.every((x) => x.fixed === undefined),
      J({ held: [held.foe, held.settled.length, [...new Set(held.settled)], held.ctxs], none: [[...new Set(rc.settled)], rc.ctxs.map((x) => x.fixed)] }));
    // E6 (L2): two pages of ONE online battle, built as battle_boot.js mountOnlineScene builds them (the match's seed, its background, foeTrainer = foeTrainerFor(the other player's figure)): page A's
    // opponent shows a figure of another class, page B's a Leader picture, page B2's a Champion picture. Both players must see the same background: the openings draw the same BG3 frames.
    const fronts = M.TF.frontChoices(rom), picOf = (pred) => (fronts.find((c) => pred(clsOf(c.trainerId))) || {}).pic;
    const leaderPic = picOf((c) => c === 32), champPic = picOf((c) => c === 38), otherPic = picOf((c) => c !== 32 && c !== 38);
    const oseed = 4242, onl = bgOf(null, oseed, true);
    const pg = (side, fig) => opening(oseed, side, { ...onl, foeTrainer: BOE.foeTrainerFor(rom, fig) }, false);
    const pA = pg(0, otherPic), pB = pg(1, leaderPic), pB2 = pg(1, champPic);
    t('E6 bg-online-both: an online battle where one player\'s figure is a Leader picture (' + leaderPic + ') or a Champion picture (' + champPic + '): both players\' openings draw the same BG3 frames, the seed\'s background (' + (oseed % 9) + '), never 12 / 19',
      clsOf(pB.foe) === 32 && clsOf(pB2.foe) === 38 && clsOf(pA.foe) !== 32 && clsOf(pA.foe) !== 38 && pA.frames.length >= 10 && pA.list === pB.list && pA.list === pB2.list && pA.settled.length >= 10 && pA.settled.every((e) => e === oseed % 9),
      J({ foes: [pA.foe, pB.foe, pB2.foe], frames: [pA.frames.length, pB.frames.length, pB2.frames.length], same: [pA.list === pB.list, pA.list === pB2.list], settled: [[...new Set(pA.settled)], [...new Set(pB.settled)], [...new Set(pB2.settled)]] }));
  }
  return f;
}

/* =================================================================================================== run */
const t0 = Date.now();
const real = await loadStack(JS);
const realFails = await suite(real);
for (const x of realFails) ok(false, 'real tree: ' + x);
pass += realFails.total - realFails.length;          // (each named check that held on the real tree counts as one pass)
ok(realFails.length === 0 && realFails.total === 38, '1. every check passes on the real tree (' + (realFails.total - realFails.length) + ' of ' + realFails.total + ')');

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
  ['battle_sys.js', 'bg-holds: only the Leader\'s answer is replaced (a Champion still draws record 19)', '  return [ENV_BY_CLASS.leader, ENV_BY_CLASS.champion].map((a) => {', '  return [ENV_BY_CLASS.leader].map((a) => {', 'E0 bg-words'],
  ['battle_sys.js', 'bg-holds: the answer replaced in the wrong half of its word', '    const o = a & 0x01ffffff, w = o & ~3, sh = (o & 2) << 3;', '    const o = a & 0x01ffffff, w = o & ~3, sh = 16 - ((o & 2) << 3);', 'E0 bg-words'],
  ['battle_sys.js', 'bg-rom-choice: every battle holds its environment (THE BATTLE CHOOSES loses the ROM\'s Leader / Champion backgrounds)', '    const fixedEnv = ctx.environmentFixed === true ? fixedEnvironmentWords(rom, eng.environment) : null;', '    const fixedEnv = fixedEnvironmentWords(rom, eng.environment);', 'E2 bg-rom-choice'],
  ['scene.js', 'bg-scene: the opening is handed over without environmentFixed', 'envFixed ? { environmentFixed: true } : {}, opts.sysClock', '{}, opts.sysClock', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: the opening\'s pre-roll of the first events is handed over without environmentFixed', '        if (envFixed) wctx.environmentFixed = true;\n', '', 'E5 bg-scene-cpu'],
  ['scene.js', 'bg-scene: the events (hits, faints, send-outs, recalls) are handed over without environmentFixed', '    if (envFixed) ctx.environmentFixed = true;\n', '', 'E5 bg-scene-cpu'],
  ['battle_boot.js', 'bg-page: a CPU battle\'s chosen background is not held', '  if (!online && Number.isInteger(chosen)) return { env: chosen, envFixed: true };', '  if (!online && Number.isInteger(chosen)) return { env: chosen, envFixed: false };', 'E5 bg-scene-cpu'],
  ['battle_boot.js', 'bg-page: an online battle\'s background is not held', '  return { env: seed % 9, envFixed: !!online };', '  return { env: seed % 9, envFixed: false };', 'E6 bg-online-both'],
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
