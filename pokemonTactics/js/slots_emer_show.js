// pokemonTactics/js/slots_emer_show.js -- THE GOLDENROD SLOT MACHINE'S OWN SHOW (RULES.md "Goldenrod's slot machines"): everything on the
// Emerald machine's screen that keeps time with the game, as the ROM runs it: the panel on the right (its seven scenes of sprites, each sprite
// moved by its own routine, their frames by the ROM's animations, the window that uncovers the A button, the shining POKé BALL palettes), the
// bet lines lit by the bet, a won line's flashes (four full ones before the coins come), the lights at the top flashing through a win, the POWER
// bolt spinning into its meter cell (or the meter emptying one cell each 20 frames when Reel Time pays), the stop button held down after A, and
// the screen's fades. The game waits on these (the coins wait for the flashes, the next spin for the lights, the bolt and the panel), so they
// are part of the game, not only of its picture. Nothing ROM-derived is written here: offsets only.
//
//   The ROM's tables (SoulGold = the Emerald machine, pokeemerald's slot_machine.c; addresses in the ROM):
//     coords     0xF3AED4  35 x { x, y } s16: where each of the panel's sprites starts (by its role)
//     callbacks  0xF3AE48  35 routine pointers: what moves each role (read by address: 0x0823CF29 still, 0x0823E9E5 a STOP letter dropping...)
//     scenes     0xF39220  7 pointers to { template, role, id } lists ending in 0xFF: insert a bet, stop the reels, a win, a loss, Reel Time,
//                          the REG BONUS, the BIG BONUS
//     templates  0xF39134  26 sprite templates (their animations; the panel's image pieces come from its 12,800-byte picture, at the code's
//                          own offsets), subtables 0xF3919C their pieces (x, y, shape, size, tile)
//     lines      0xF393C0  the five lines' palette slots; 0xF393FC each bet's lines, 0xF393F8 how many; litPals 0xF39404 their lit colours
//     lightPals  0xF390D0  the top lights' three flash palettes; shinePals 0xF392F8 the POKé BALL's three shines and its own palette
//     pikaTiles  0xF390DC  the POWER meter's cells (lit, unlit; the first and the sixteenth have their own ends); buttons 0xF390BA the stop
//                          buttons' columns
//   The pictures (slotMachineArt): the machine 0x6621B4 (compressed 4bpp tiles), its palettes 0x662C5C (5 x 16) and the info box's text palette
//     0xF39560, the machine's tilemap 0x661CB4 and the info box's 0x6617B4 (32 x 20 each), the reels' white 0x65F030, the panel's picture
//     0x660290 (compressed, 12,800 bytes), the coin digits (the sprite sheets 0xF3A030..), the POWER bolt 0x65FFF0, the sprite palettes 0xF395BC
// Pure ES module: no DOM, no clock.
import { decompressAny } from '../../pokemonarena/js/gfxcodec.js';

export const SLOT_SHOW_ROM = Object.freeze({
  emer: Object.freeze({ kind: 'emer', coords: 0xf3aed4, callbacks: 0xf3ae48, scenes: 0xf39220, templates: 0xf39134, subtables: 0xf3919c,
    linePalOffs: 0xf393c0, betLines: 0xf393fc, linesPerBet: 0xf393f8, litPals: 0xf39404, lightPals: 0xf390d0, shinePals: 0xf392f8,
    pikaTiles: 0xf390dc, buttonOffs: 0xf390ba, boltAffine: 0xf39b18,   // the bolt's affine animations (one: its spin)
   
    // Reel Time (its window, Pikachu, the machine and their sprites): their animation tables, the smoke's growth, the pieces' tables
    rt: Object.freeze({ pikaAnims: 0xf39430, numAnims: 0xf39bc8, boltAnims: 0xf39bc4, explAnims: 0xf39bc0, duckAnims: 0xf39be0, smokeAffine: 0xf39b6c,
      pikaAnimIds: 0x23e180 /* the code's literal {1, 1, 2, 2} */, boltDelays: 0xf39308, auraDelays: 0xf39310 }),
    art: Object.freeze({ menuGfx: 0x6621b4, menuPal: 0x662c5c, menuPals: 5, unkPal: 0xf39560, menuMap: 0x661cb4, infoMap: 0x6617b4, reelBg: 0x65f030,
      digGfx: 0x660290, sheets: 0xf39ff8, sprPals: 0xf395bc, bolt: 0x65fff0, symTag: 0, numTag: 7,
      // Reel Time: its picture (compressed: Pikachu's five frames, the machine's antennae, the machine, the broken machine), its window's
      // tilemap (11 rows x 20), its sprites' frame tables (in their templates) and piece tables
      rtGfx: 0xf3a0a8, rtWindow: 0xf39e40, rtTemplates: Object.freeze({ num: [0xf39448, 6], shadow: [0xf39460, 1], gap: [0xf39480, 1], bolt: [0xf39390, 2],
        aura: [0xf393a8, 1], explosion: [0xf393e0, 2], duck: [0xf3923c, 1], smoke: [0xf39268, 1] }),
      rtPieces: Object.freeze({ antennae: 0xf39418, machine: 0xf39420, broken: 0xf39260, shadow: 0xf39478, gap: 0xf39498 }) }) }),
});
export const DIG = Object.freeze({ INSERT_BET: 0, STOP_REEL: 1, WIN: 2, LOSE: 3, REEL_TIME: 4, BONUS_REG: 5, BONUS_BIG: 6 });
const ROLES = 35, TEMPLATES = 26, SCENES = 7, EMPTY = 25, A_BUTTON = 5;
// the routines by their ROM addresses (the callbacks table holds pointers; a ROM whose pointers are other plays no show)
const CB_AT = Object.freeze({ 0x0823cf29: 'static', 0x0823e9e5: 'stop', 0x0823e289: 'aStop', 0x0823e959: 'rock', 0x0823cf31: 'smoke',
  0x082408a5: 'smokeNE', 0x08240909: 'smokeSW', 0x0824096d: 'smokeSE', 0x0823cf89: 'reel', 0x0823cfed: 'time', 0x0823e1f1: 'number',
  0x0823dfbd: 'shine', 0x0823d04d: 'reg', 0x0823def1: 'big', 0x0823f165: 'aStart' });
// how many animations each template's table holds (the A button 2, the Reel Time number 5, the POKé BALL 2; the rest one)
const ANIM_COUNT = Object.freeze({ 5: 2, 7: 5, 8: 2, 9: 1 });

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const s16 = (b, o) => { const v = u16(b, o); return v & 0x8000 ? v - 0x10000 : v; };
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptr = (b, o) => { const p = u32(b, o) - 0x08000000; return p >= 0 && p < b.length ? p : -1; };

/** an animation (union AnimCmd, 4 bytes each): frames { img, dur, hf, vf }, then an end, a jump or a loop */
export function readAnim(rom, a) {
  const cmds = [];
  for (let i = 0; i < 64; i++) {
    const w = u32(rom, a + 4 * i), t = w & 0xffff, arg = (w >> 16) & 63;
    if (t === 0xffff) { cmds.push({ end: true }); break; }
    if (t === 0xfffe) { cmds.push({ jump: arg }); break; }
    if (t === 0xfffd) { cmds.push({ loop: arg }); continue; }
    cmds.push({ img: t, dur: arg, hf: !!(w & 0x400000), vf: !!(w & 0x800000) });
  }
  return cmds;
}

/** The show's tables from one ROM, or null when its bytes are not what was read. */
export function readSlotShow(rom, S) {
  if (!rom || !S || S.kind !== 'emer' || S.coords + 4 * ROLES > rom.length) return null;
  const coords = []; for (let i = 0; i < ROLES; i++) coords.push([s16(rom, S.coords + 4 * i), s16(rom, S.coords + 4 * i + 2)]);
  const cbs = []; for (let i = 0; i < ROLES; i++) { const n = CB_AT[u32(rom, S.callbacks + 4 * i)]; if (!n) return null; cbs.push(n); }
  const scenes = [];
  for (let s = 0; s < SCENES; s++) {
    let p = ptr(rom, S.scenes + 4 * s); if (p < 0) return null;
    const list = []; for (let k = 0; k < 12 && rom[p] !== 0xff; k++, p += 4) list.push({ tmpl: rom[p], role: rom[p + 1], id: s16(rom, p + 2) });
    if (list.some((e) => e.tmpl >= TEMPLATES || e.role >= ROLES)) return null;
    scenes.push(list);
  }
  const anims = [];
  for (let t = 0; t < TEMPLATES; t++) {
    const tp = ptr(rom, S.templates + 4 * t); if (tp < 0) return null;
    const at = ptr(rom, tp + 8), list = [];
    if (at >= 0) for (let k = 0; k < (ANIM_COUNT[t] || 1); k++) { const a = ptr(rom, at + 4 * k); if (a < 0) return null; list.push(readAnim(rom, a)); }
    anims.push(list);
  }
  const linePalOffs = Array.from(rom.subarray(S.linePalOffs, S.linePalOffs + 5));
  const betLines = [0, 1, 2].map((b) => [rom[S.betLines + 2 * b], rom[S.betLines + 2 * b + 1]]);
  const linesPerBet = Array.from(rom.subarray(S.linesPerBet, S.linesPerBet + 3));
  if (linePalOffs.some((o) => o < 64 || o >= 80) || betLines.flat().some((l) => l > 4) || linesPerBet.some((n) => n < 1 || n > 2)) return null;
  const pikaTiles = [0, 1, 2].map((i) => [u16(rom, S.pikaTiles + 4 * i), u16(rom, S.pikaTiles + 4 * i + 2)]);
  const buttonOffs = [0, 1, 2].map((i) => s16(rom, S.buttonOffs + 2 * i));
  const bolt = [];                                                     // the bolt's spin (AffineAnimCmd: x, y scale, rotation, duration)
  const ba = ptr(rom, S.boltAffine);
  for (let i = 0; i < 16 && ba >= 0; i++) { const o = ba + 8 * i; if (u16(rom, o) === 0x7fff) break; bolt.push({ rot: (rom[o + 4] << 24) >> 24, dur: rom[o + 5] }); }
  if (!bolt.length) return null;
  const rt = readRt(rom, S.rt); if (!rt) return null;
  return { coords, cbs, scenes, anims, linePalOffs, betLines, linesPerBet, pikaTiles, buttonOffs, bolt, rt };
}

/** Reel Time's tables: its sprites' animations (Pikachu's six, the numbers' six, the bolt's, the explosion's, the ducks'), the smoke's growth
 *  (an affine animation: frames, a loop), Pikachu's animation and the bolts' and the aura's delays by speed */
function readRt(rom, X) {
  if (!X) return null;
  const table = (a, n) => { const out = []; for (let k = 0; k < n; k++) { const p = ptr(rom, a + 4 * k); if (p < 0) return null; out.push(readAnim(rom, p)); } return out; };
  const pika = table(X.pikaAnims, 6), nums = table(X.numAnims, 6), bolt = table(X.boltAnims, 1), expl = table(X.explAnims, 1), duck = table(X.duckAnims, 1);
  if (!pika || !nums || !bolt || !expl || !duck) return null;
  const sa = ptr(rom, X.smokeAffine); if (sa < 0) return null;
  const smoke = [];
  for (let i = 0; i < 16; i++) {
    const o = sa + 8 * i, t = s16(rom, o);
    if (t === 0x7fff) { smoke.push({ end: true }); break; }
    if (t === 0x7ffd) { smoke.push({ loop: s16(rom, o + 2) }); continue; }
    if (t === 0x7ffe) { smoke.push({ jump: s16(rom, o + 2) }); break; }
    smoke.push({ x: t, y: s16(rom, o + 2), rot: (rom[o + 4] << 24) >> 24, dur: rom[o + 5] });
  }
  const pikaIds = Array.from(rom.subarray(X.pikaAnimIds, X.pikaAnimIds + 4));
  const boltDelays = [0, 1, 2, 3].map((i) => s16(rom, X.boltDelays + 2 * i)), auraDelays = [0, 1, 2, 3].map((i) => s16(rom, X.auraDelays + 2 * i));
  if (pikaIds.some((v) => v > 5) || boltDelays.some((v) => v <= 0) || auraDelays.some((v) => v <= 0)) return null;
  return { pika, nums, bolt, expl, duck, smoke, pikaIds, boltDelays, auraDelays };
}

/* ---- the sine table (gSineTable: 256 steps of a turn, 256 at the peak) ---- */
const SINE = (() => { const t = []; for (let i = 0; i < 256; i++) { const v = Math.sin((i * Math.PI) / 128) * 256; t.push(Math.sign(v) * Math.floor(Math.abs(v) + 1e-9)); } return t; })();
const Sin = (a, amp) => (amp * SINE[a & 255]) >> 8, Cos = (a, amp) => (amp * SINE[(a + 64) & 255]) >> 8;

/** A fresh show (the machine as SlotMachineSetup leaves it: no scene, the window open, no line lit, the meter empty). */
export function showNew() {
  return { scene: -1, spr: [], win: { l: 0, r: 240, t: 0, b: 160, obj: true }, shine: -1, mosaic: 0,
    lit: [false, false, false, false, false], flash: [0, 1, 2, 3, 4].map(() => ({ on: false, full: 0, delay: 0, color: 0, incr: 0, orig: false })),
    lights: null, lightPal: -1, bolt: { st: 'idle', n: 0, t: 0, spr: null, busy: false }, meter: 0, meterOn: true, btn: [-1, -1, -1],
    fade: null, fadeY: { bg: 0, obj: 0 }, map: 'menu', bg3: true, infoText: false, rt: null };
}

/* ---- the screen's fades (BeginNormalPaletteFade / UpdateNormalPaletteFade: 2 levels a frame pair, the BG palettes, then the OBJ ones) ---- */
function fadeStep(S) {
  const F = S.fade; if (!F || !F.active) return;
  if (F.fin) { if (F.cnt === 4) { F.active = false; F.fin = false; F.cnt = 0; } else F.cnt++; return; }
  S.fadeY[F.tog ? 'obj' : 'bg'] = F.y;
  F.tog ^= 1;
  if (!F.tog) {
    if (F.y === F.target) F.fin = true;
    else F.y = F.dec ? Math.max(F.target, F.y - 2) : Math.min(F.target, F.y + 2);
  }
}
export function fadeBegin(S, from, to) {
  if (S.fade && S.fade.active) return false;
  S.fade = { y: from, target: to, dec: from > to, tog: 0, fin: false, cnt: 0, active: true };
  fadeStep(S);
  return true;
}
export const fading = (S) => !!(S.fade && S.fade.active);

/* ---- the sprites' animations (BeginAnim / ContinueAnim) ---- */
export function animNew() { return { num: 0, idx: 0, delay: 0, ended: false, paused: false, loop: 0, img: 0, hf: false, vf: false, begin: true }; }
function animFrame(A, c) { let d = c.dur; if (d) d--; A.delay = d; A.hf = c.hf; A.vf = c.vf; A.img = c.img; }
export function animStep(A, anims) {
  const L = anims[A.num]; if (!L) return;
  if (A.begin) {
    A.idx = 0; A.ended = false; A.loop = 0;
    const c = L[0]; if (!c || c.end) return;
    A.begin = false; animFrame(A, c); return;
  }
  if (A.delay) { if (!A.paused) A.delay--; return; }
  if (A.paused) return;
  A.idx++;
  const c = L[A.idx];
  if (!c || c.end) { A.idx--; A.ended = true; return; }
  if (c.jump !== undefined) { A.idx = c.jump; animFrame(A, L[A.idx]); return; }
  if (c.loop !== undefined) {                                          // AnimCmd_loop
    if (A.loop) A.loop--; else A.loop = c.loop;
    if (A.loop) { A.idx--; while (A.idx > 0 && !(L[A.idx - 1] && L[A.idx - 1].loop !== undefined)) A.idx--; A.idx--; }
    animStep(A, anims); return;
  }
  animFrame(A, c);
}
export const startAnim = (A, n) => { A.num = n; A.begin = true; A.ended = false; };
const startAnimIfDifferent = (A, n) => { if (A.num !== n) startAnim(A, n); };

/* ---- the panel (CreateDigitalDisplayScene, its routines, IsDigitalDisplayAnimFinished) ---- */
function digSprite(tmpl, cb, x, y, sid) {
  return { tmpl, cb, x, y, x2: 0, y2: 0, st: 0, c: 0, d2: 0, d3: 0, sid, wait: true, inv: tmpl === EMPTY, sub: 0, hf: false, vf: false, mosaic: false, anim: animNew() };
}
function sceneExit(S) {
  switch (S.scene) {
    case DIG.INSERT_BET: S.win = { l: 0, r: 240, t: 0, b: 160, obj: true }; break;   // EndDigitalDisplayScene_InsertBet
    case DIG.STOP_REEL: S.mosaic = 0; break;                                            // the mosaic off
    case DIG.WIN: case DIG.BONUS_REG: case DIG.BONUS_BIG: S.shine = -1; break;          // the panel's own palette back
    default: break;
  }
}
export function destroyScene(S) { if (S.scene >= 0) sceneExit(S); S.spr = []; }
export function createScene(S, T, id) {
  destroyScene(S);
  S.scene = id;
  for (const e of T.scenes[id]) S.spr.push(digSprite(e.tmpl, T.cbs[e.role], T.coords[e.role][0], T.coords[e.role][1], e.id));
}
export const sceneDone = (S) => S.spr.every((s) => !s.wait);

/** one sprite's routine (the ROM's SpriteCB_DigitalDisplay_*); G the game (its Reel Time spins, its bet) */
function digRoutine(S, s, G) {
  switch (s.cb) {
    case 'static': s.wait = false; break;
    case 'dummy': break;
    case 'smoke': case 'smokeNE': case 'smokeSW': case 'smokeSE': {
      if (s.cb === 'smokeNE' || s.cb === 'smokeSE') s.hf = true;
      if (s.cb === 'smokeSW' || s.cb === 'smokeSE') s.vf = true;
      if (s.c++ >= 16) { s.sub ^= 1; s.c = 0; }
      s.x2 = 0; s.y2 = 0;
      if (s.sub) { s.x2 = [4, -4, 4, -4][s.sid]; s.y2 = [4, 4, -4, -4][s.sid]; }
      break;
    }
    case 'reel':
      if (s.st === 0) { s.x += 4; if (s.x >= 208) { s.x = 208; s.st++; } }
      else if (s.st === 1) { if (++s.c > 90) s.st++; }
      else if (s.st === 2) { s.x += 4; if (s.x >= 272) s.st++; }
      else s.wait = false;
      break;
    case 'time':
      if (s.st === 0) { s.x -= 4; if (s.x <= 208) { s.x = 208; s.st++; } }
      else if (s.st === 1) { if (++s.c > 90) s.st++; }
      else if (s.st === 2) { s.x -= 4; if (s.x <= 144) s.st++; }
      else s.wait = false;
      break;
    case 'number':
      if (s.st === 0) { startAnim(s.anim, Math.max(0, (G.rtLeft | 0) - 1)); s.st++; }
      if (s.st === 1) { if (++s.c >= 4) { s.st++; s.c = 0; } }
      else if (s.st === 2) { s.x += 4; if (s.x >= 208) { s.x = 208; s.st++; } }
      else if (s.st === 3) { if (++s.c > 90) s.st++; }
      else if (s.st === 4) { s.x += 4; if (s.x >= 248) s.st++; }
      else if (s.st === 5) s.wait = false;
      break;
    case 'rock':
      if (s.st === 0) { s.anim.paused = true; s.st++; }
      if (s.st === 1) { s.y += 8; if (s.y >= 0x70) { s.y = 0x70; s.c = 16; s.st++; } }
      else if (s.st === 2) {
        if (s.d2 === 0) {
          s.y -= s.c; s.c = -s.c;
          if (++s.d3 >= 2) { s.c >>= 2; s.d3 = 0; if (s.c === 0) { s.st++; s.wait = false; s.anim.paused = false; } }
        }
        s.d2 = (s.d2 + 1) & 7;
      }
      break;
    case 'stop':
      if (s.st === 0) { if (++s.c > 8) s.st++; }
      else if (s.st === 1) { s.y += 2; if (s.y >= 0x30) { s.y = 0x30; s.st++; s.wait = false; } }
      break;
    case 'aStop':
      if (s.st === 0) {
        s.inv = true;
        if (++s.c > 0x20) { s.st++; s.c = 5; s.mosaic = true; s.inv = false; startAnim(s.anim, 1); S.mosaic = s.c; }
      } else if (s.st === 1) {
        s.c -= s.d2 >> 8; if (s.c < 0) s.c = 0;
        S.mosaic = s.c;
        s.d2 = (s.d2 & 0xff) + 0x80;
        if (s.c === 0) { s.st++; s.wait = false; s.mosaic = false; startAnim(s.anim, 0); }
      }
      break;
    case 'shine':
      if (s.c < 3) { S.shine = s.c; if (++s.d2 >= 4) { s.c++; s.d2 = 0; } }
      else { S.shine = 3; if (++s.d2 >= 25) { s.c = 0; s.d2 = 0; } }
      startAnimIfDifferent(s.anim, 1);
      s.wait = false;
      break;
    case 'reg':
      if (s.st === 0) {
        s.x2 = [0, -40, 0, 0, 48, 0, 24, 0][s.sid]; s.y2 = [-32, 0, -32, -48, 0, -48, 0, -48][s.sid]; s.c = [16, 12, 16, 0, 0, 4, 8, 8][s.sid];
        s.st++;
      }
      if (s.st === 1) { if (s.c-- === 0) s.st++; }
      else if (s.st === 2) {
        if (s.x2 > 0) s.x2 -= 4; else if (s.x2 < 0) s.x2 += 4;
        if (s.y2 > 0) s.y2 -= 4; else if (s.y2 < 0) s.y2 += 4;
        if (s.x2 === 0 && s.y2 === 0) s.st++;
      }
      break;
    case 'big': {
      const a = [160, 192, 224, 104, 80, 64, 48, 24][s.sid];
      if (s.st === 0) { s.st++; s.c = 12; }
      s.x2 = Cos(a, s.c); s.y2 = Sin(a, s.c);
      if (s.c !== 0) s.c--;
      break;
    }
    case 'aStart':
      if (s.st === 0) { S.win = { l: 176, r: 240, t: 32, b: 136, obj: false }; s.inv = true; s.st++; }
      if (s.st === 1) {
        s.c += 2; s.d2 = Math.min(208, s.c + 176); s.d3 = Math.max(208, 240 - s.c);
        S.win.l = s.d2; S.win.r = s.d3;
        if (s.c > 51) { s.st++; S.win.obj = true; }
      } else if (s.st >= 2) {
        if (s.st === 2) {
          if (G.bet === 0) break;
          S.spr.push(digSprite(A_BUTTON, 'dummy', 208, 116, 0));       // AddDigitalDisplaySprite: the A button, still
          S.win = { l: 192, r: 224, t: 104, b: 128, obj: false };
          s.st++; s.c = 0;
        }
        if (s.st === 3) {
          s.c += 2; s.d2 = Math.min(208, s.c + 192); s.d3 = Math.max(208, 224 - s.c);
          S.win.l = s.d2; S.win.r = s.d3;
          if (s.c > 15) { s.st++; S.win.obj = true; }
        }
      }
      break;
    default: break;
  }
}

/* ---- the bet lines (LightenBetTiles / DarkenBetTiles) and a won line's flashes (SpriteCB_FlashMatchingLines) ---- */
export function lightBet(S, T, bet, on) { for (let i = 0; i < T.linesPerBet[bet]; i++) S.lit[T.betLines[bet][i]] = on; }
export function flashLine(S, line) { S.flash[line] = { on: true, full: 4, delay: 0, color: 0, incr: 2, orig: false }; }
export const linesDoneFlashing = (S) => S.flash.every((F) => !(F.on && F.full));
export function tryStopLines(S) {
  let all = true;
  for (const F of S.flash) { if (!F.on) continue; if (F.orig) F.on = false; else all = false; }
  return all;
}
function flashStep(F) {
  if (!F.on) return;
  if (!F.delay--) {
    F.orig = false; F.delay = 1; F.color += F.incr;
    const max = F.full ? 8 : 4;
    if (F.color <= 0) { F.orig = true; F.incr = -F.incr; if (F.full) F.full--; }
    else if (F.color >= max) F.incr = -F.incr;
    if (F.full) F.delay <<= 1;
  }
}

/* ---- the lights at the top (Task_FlashSlotMachineLights / TryStopSlotMachineLights) ---- */
export function startLights(S) { S.lights = { delay: 0, st: 0, dir: 1 }; lightsStep(S); }
function lightsStep(S) {
  const L = S.lights; if (!L) return;
  if (!L.delay--) { L.delay = 4; L.st += L.dir; if (L.st === 0 || L.st === 2) L.dir = -L.dir; }
  S.lightPal = L.st;
}
export function tryStopLights(S) { if (!S.lights) return true; if (S.lights.st === 0) { S.lights = null; S.lightPal = -1; return true; } return false; }

/* ---- the POWER meter (Task_CreatePikaPowerBolt: a bolt spins in, then its cell lights; Reel Time's pay empties it a cell each 20 frames) ---- */
export function addBolt(S) { const B = S.bolt; B.st = 'add'; B.n++; B.t = 0; B.busy = true; B.spr = null; }
export function resetBolts(S) { const B = S.bolt; B.st = 'clear'; B.t = 0; B.busy = true; B.spr = null; }
export function setMeter(S, n) { S.meter = n; S.bolt.n = n; S.meterOn = true; }   // LoadPikaPowerMeter
function boltTaskStep(S, T) {
  const B = S.bolt;
  if (B.st === 'add') { B.spr = { x: (B.n << 3) + 20, y: 20, rot: 0, cmd: 0, delay: 0, ended: false, begin: true, done: false }; B.st = 'wait'; }
  else if (B.st === 'wait') { if (B.spr && B.spr.done) { S.meter = B.n; B.spr = null; B.st = 'idle'; B.busy = false; } }
  else if (B.st === 'clear') {
    if (B.t === 0) { S.meter = Math.max(0, B.n - 1); B.n--; }
    if (++B.t >= 20) B.t = 0;
    if (B.n <= 0) { B.n = 0; B.st = 'idle'; B.busy = false; }
  }
}
function boltSpriteStep(B, T) {
  const P = B.spr; if (!P) return;
  if (P.ended) P.done = true;                                          // SpriteCB_PikaPowerBolt (before the animation runs)
  const L = T.bolt;
  if (P.begin) { P.begin = false; P.cmd = 0; const c = L[0]; P.rot = (P.rot + c.rot) & 255; P.delay = c.dur - 1; return; }
  if (P.delay) { P.delay--; P.rot = (P.rot + L[P.cmd].rot) & 255; return; }
  P.cmd++;
  const c = L[P.cmd];
  if (!c) { P.cmd--; P.ended = true; return; }
  if (c.dur) { P.rot = (P.rot + c.rot) & 255; P.delay = c.dur - 1; } else P.delay = 0;
}

/* ---- a stop button held down (Task_PressStopReelButton: 13 frames) ---- */
export function pressButton(S, reel) { S.btn[reel] = 0; }
function buttonStep(S) { for (let r = 0; r < 3; r++) if (S.btn[r] >= 0) { if (++S.btn[r] > 12) S.btn[r] = -1; } }

/* ---- Reel Time's window and sprites (ReelTime_*, CreateReelTime*Sprite(s), their routines) ---- */
// the window: BG1's tilemap rows 4-14 (a 20-column picture), scrolled by BG1HOFS / VOFS; the sprites that move with the window use
// gSpriteCoordOffsetX / Y (`coord`)
function rtSprite(kind, x, y, sub, extra = {}) {
  return { kind, x, y, x2: 0, y2: 0, sub, inv: false, hf: false, vf: false, coord: false, anim: animNew(), d: [0, 0, 0, 0, 0, 0, 0, 0], ...extra };
}
export function rtShowInit(S) {                                       // ReelTime_Init's pictures: the window's first column, its sprites
  const W = { offX: 0, offY: 0, hofs: 0, vofs: 0, cols: new Array(32).fill(-1), spr: [], aura: false };
  W.cols[30] = 0;                                                     // LoadReelTimeWindowTilemap(REG_OFFSET_BG3VOFS = 30, 0)
  W.spr.push(rtSprite('antennae', 368, 52, 7, { coord: true }), rtSprite('machine', 368, 84, 7, { coord: true }), rtSprite('pika', 280, 80, 1, { coord: true }));
  for (let i = 0; i < 3; i++) { const n = rtSprite('num', 368, 0, 10, { coord: true }); n.d[7] = 20 * i; W.spr.push(n); }
  W.spr.push(rtSprite('shadow', 368, 100, 9, { coord: true, id: 0 }), rtSprite('shadow', 288, 104, 4, { coord: true, id: 1 }), rtSprite('gap', 368, 76, 11, { coord: true }));
  S.rt = W;
}
const rtKill = (W, ...kinds) => { W.spr = W.spr.filter((s) => !kinds.includes(s.kind)); };
export function rtCol(S, bgCol, col) { if (S.rt) S.rt.cols[bgCol & 31] = col; }
export function rtClearCol(S, bgCol) { if (S.rt) S.rt.cols[bgCol & 31] = -1; }
export function rtStartBolts(S) {                                     // CreateReelTimeBoltSprites + CreateReelTimePikachuAuraSprites
  const W = S.rt; if (!W) return;
  const a = rtSprite('bolt', 152, 32, 5, { hf: true }); a.d[0] = 8; a.d[1] = -1; a.d[2] = -1; a.d[7] = 32;
  const b = rtSprite('bolt', 184, 32, 5); b.d[1] = 1; b.d[2] = -1; b.d[7] = 32;
  const l = rtSprite('aura', 72, 80, 3); l.d[0] = 1; l.d[5] = 0; l.d[6] = 16; l.d[7] = 8;
  const r = rtSprite('aura', 104, 80, 3, { hf: true });
  W.spr.push(a, b, l, r);
}
export function rtSetDelays(S, bolt, aura) {
  const W = S.rt; if (!W) return;
  if (bolt !== null) W.spr.filter((s) => s.kind === 'bolt').forEach((s) => { s.d[7] = bolt; });
  const l = W.spr.find((s) => s.kind === 'aura' && s.d[0]); if (l && aura !== null) l.d[7] = aura;
}
export function rtPikaAnim(S, n, restart = false) { const p = S.rt && S.rt.spr.find((s) => s.kind === 'pika'); if (p) { if (restart) startAnim(p.anim, n); else startAnimIfDifferent(p.anim, n); } }
export function rtEndBolts(S) { const W = S.rt; if (!W) return; rtKill(W, 'bolt', 'aura'); W.aura = false; }   // the aura's colour back
export function rtExplode(S) {                                        // ReelTime_ExplodeMachine
  const W = S.rt; if (!W) return;
  rtKill(W, 'antennae', 'machine', 'gap', 'num', 'bolt', 'aura'); W.aura = false;
  W.spr.push(rtSprite('explosion', 168, 80, 6));
  const sh = W.spr.find((s) => s.kind === 'shadow' && s.id === 0); if (sh) sh.inv = true;
  rtPikaAnim(S, 5);
}
export function rtAfterBlast(S) {                                     // the explosion gone: the ducks, the broken machine, the smoke
  const W = S.rt; if (!W) return;
  rtKill(W, 'explosion');
  [0, 0x40, 0x80, 0xc0].forEach((a) => { const d = rtSprite('duck', 80 - W.offX, 68, 0, { coord: true }); d.d[0] = a; W.spr.push(d); });
  W.spr.push(rtSprite('broken', 168 - W.offX, 80, 7, { coord: true }));
  W.spr.push(rtSprite('smoke', 168, 60, 8, { aff: { begin: true, idx: 0, delay: 0, loop: 0, x: 0x100, y: 0x100, ended: false } }));
  const sh = W.spr.find((s) => s.kind === 'shadow' && s.id === 0); if (sh) sh.inv = false;
}
export const rtSmokeDone = (S) => { const m = S.rt && S.rt.spr.find((s) => s.kind === 'smoke'); return !!(m && m.d[7]); };
export function rtKillSmoke(S) { if (S.rt) rtKill(S.rt, 'smoke'); }
export function rtSuccessDone(S) { if (S.rt) rtKill(S.rt, 'pika', 'antennae', 'machine', 'gap', 'num', 'shadow'); }   // ReelTime_DestroySprites
export function rtEnd(S) { S.rt = null; }                              // the window and its sprites gone

/** the smoke's growth (AffineAnimCmd frames, a loop): BeginAffineAnim / ContinueAffineAnim */
function affStep(A, L) {
  const frame = (c) => { if (c.dur) { A.delay = c.dur - 1; A.x += c.x; A.y += c.y; } else { A.x = c.x; A.y = c.y; A.delay = 0; } };
  if (A.begin) { A.begin = false; A.idx = 0; A.loop = 0; A.ended = false; frame(L[0]); return; }
  if (A.delay) { A.delay--; const c = L[A.idx]; A.x += c.x; A.y += c.y; return; }
  for (let guard = 0; guard < 16; guard++) {
    A.idx++;
    const c = L[A.idx];
    if (!c || c.end) { A.ended = true; A.idx--; return; }
    if (c.loop !== undefined) {
      if (A.loop) A.loop--; else A.loop = c.loop;
      if (A.loop) { A.idx--; while (A.idx > 0 && !(L[A.idx - 1] && L[A.idx - 1].loop !== undefined)) A.idx--; A.idx--; }
      continue;                                                        // ContinueAffineAnim: the next command now
    }
    if (c.jump !== undefined) { A.idx = c.jump; frame(L[A.idx]); return; }
    frame(c); return;
  }
}
/** one frame of Reel Time's sprites: their routines, then their animations */
function rtSpritesStep(S, T, G) {
  const W = S.rt, X = T.rt; if (!W) return;
  for (const s of W.spr) {
    switch (s.kind) {
      case 'pika':                                                     // SpriteCB_ReelTimePikachu: the cheer's hop
        s.x2 = 0; s.y2 = 0;
        if (s.anim.num === 4) { s.x2 = 8; s.y2 = 8; if ((s.anim.idx !== 0 && s.anim.delay !== 0) || (s.anim.idx === 0 && s.anim.delay === 0)) s.y2 = -8; }
        break;
      case 'num': {                                                    // SpriteCB_ReelTimeNumbers
        const r0 = ((((G.rt ? G.rt.pix : 0) + s.d[7]) & 0xffff) << 16 >> 16) % 40;
        const pos = 6 - Math.floor((G.rt ? G.rt.pix : 0) / 20), syms = T.rtSyms || [0, 1, 2, 3, 4, 5];   // GetReelTimeSymbol
        s.y = r0 + 59; startAnimIfDifferent(s.anim, syms[(((pos + Math.trunc(r0 / 20)) % 6) + 6) % 6]);
        break;
      }
      case 'bolt':                                                     // SpriteCB_ReelTimeBolt
        if (s.d[0] !== 0) { s.d[0]--; s.x2 = 0; s.y2 = 0; s.inv = true; }
        else { s.inv = false; s.x2 += s.d[1]; s.y2 += s.d[2]; if (++s.d[3] >= 8) { s.d[0] = s.d[7]; s.d[3] = 0; } }
        break;
      case 'aura':                                                     // SpriteCB_ReelTimePikachuAura: colour 3 flashes white
        if (s.d[0] && --s.d[6] <= 0) { W.aura = s.d[5] === 0; s.d[5] = (s.d[5] + 1) & 1; s.d[6] = s.d[7]; }
        break;
      case 'explosion': s.y2 = W.offY; break;
      case 'duck':                                                     // SpriteCB_ReelTimeDuck: round Pikachu
        s.d[0] = (s.d[0] - 2) & 0xff; s.x2 = Cos(s.d[0], 20); s.y2 = Sin(s.d[0], 6); s.sub = s.d[0] >= 0x80 ? 2 : 0;
        if (++s.d[1] >= 16) { s.hf = !s.hf; s.d[1] = 0; }
        break;
      case 'smoke':                                                    // SpriteCB_ReelTimeSmoke
        if (s.d[0] === 0) { if (s.aff.ended) s.d[0]++; }
        else if (s.d[0] === 1) { s.inv = !s.inv; if (++s.d[2] >= 24) { s.d[0]++; s.d[2] = 0; } }
        else { s.inv = true; if (++s.d[2] >= 16) s.d[7] = 1; }
        s.d[1] = (s.d[1] & 0xff) + 16; s.y2 -= s.d[1] >> 8;
        break;
      default: break;
    }
    const anims = s.kind === 'pika' ? X.pika : s.kind === 'num' ? X.nums : s.kind === 'bolt' ? X.bolt : s.kind === 'explosion' ? X.expl : s.kind === 'duck' ? X.duck : null;
    if (anims) animStep(s.anim, anims);
    if (s.aff) affStep(s.aff, X.smoke);
  }
}

/** What the screen draws of the show (plain data). */
export function showView(S) {
  if (!S) return null;
  return { scene: S.scene, win: { ...S.win }, shine: S.shine, mosaic: S.mosaic, lit: S.lit.slice(), flash: S.flash.map((F) => (F.on ? F.color : 0)),
    lightPal: S.lightPal, meter: S.meter, meterOn: S.meterOn, btn: S.btn.map((b) => b >= 0), fadeY: { ...S.fadeY }, map: S.map, bg3: S.bg3, infoText: S.infoText,
    bolt: S.bolt.spr ? { x: S.bolt.spr.x, y: S.bolt.spr.y, rot: S.bolt.spr.rot } : null,
    spr: S.spr.map((s) => ({ tmpl: s.tmpl, x: s.x + s.x2, y: s.y + s.y2, inv: s.inv, sub: s.sub, img: s.anim.img, hf: s.hf !== s.anim.hf, vf: s.vf !== s.anim.vf, mosaic: s.mosaic })),
    rt: S.rt ? { hofs: S.rt.hofs, vofs: S.rt.vofs, cols: S.rt.cols.slice(), aura: S.rt.aura,
      spr: S.rt.spr.map((s) => ({ kind: s.kind, x: s.x + s.x2 + (s.coord ? S.rt.offX : 0), y: s.y + s.y2 + (s.coord ? S.rt.offY : 0), sub: s.sub, inv: s.inv,
        img: s.anim.img, hf: s.hf !== s.anim.hf, vf: s.vf !== s.anim.vf, scale: s.aff ? s.aff.x : 0 })) } : null };
}

/** One frame of the show, after the game's own tasks (the tasks, then the sprites, then the fade: CB2_SlotMachine). */
export function showTick(S, T, G) {
  if (!S || !T) return;
  boltTaskStep(S, T);
  lightsStep(S);
  buttonStep(S);
  for (const F of S.flash) flashStep(F);
  for (let i = 0; i < S.spr.length; i++) { const s = S.spr[i]; digRoutine(S, s, G); animStep(s.anim, T.anims[s.tmpl] || []); }   // a sprite made now runs now
  boltSpriteStep(S.bolt, T);
  rtSpritesStep(S, T, G);
  fadeStep(S);
}

/* ---- the pictures ---- */
// the panel's image pieces: their offsets in its picture (AllocDigitalDisplayGfx: the code's own numbers, the same in SoulGold), by template
const DIG_IMAGES = Object.freeze([[0], [0x600], [0x800], [0xc00], [0x1000], [0x1c00, 0x1e00], [0x2000], [0x2280, 0x2300, 0x2380, 0x2400, 0x2480],
  [0x2600, 0x2a80], [0x2f00, 0x3080], [0xa00], [0xa00], [0xa00], [0xa00], [0x1400], [0x1400], [0x1400], [0x1400], [0x1400], [0x1600], [0x1600],
  [0x1600], [0x1900], [0x1900], [0x1900], []]);
// OAM shapes and sizes: [shape][size] = [w, h]
export const OAM_DIMS = Object.freeze([[[8, 8], [16, 16], [32, 32], [64, 64]], [[16, 8], [32, 8], [32, 16], [64, 32]], [[8, 16], [8, 32], [16, 32], [32, 64]]]);
const rgb = (c) => [c & 31, (c >> 5) & 31, (c >> 10) & 31];          // 5-bit components (the fades blend these)
const pal16 = (rom, p) => { const c = []; for (let i = 0; i < 16; i++) c.push(rgb(u16(rom, p + 2 * i))); return c; };

/** The machine's pictures from one ROM, or null. Colours are 5-bit [r, g, b]. */
export function slotMachineArt(rom, S = SLOT_SHOW_ROM.emer) {
  const A = S && S.art; if (!rom || !A) return null;
  const dec = (a) => { try { const d = decompressAny(rom, a); return d && d.data ? d.data : null; } catch (_e) { return null; } };
  const tiles = dec(A.menuGfx), dig = dec(A.digGfx);
  if (!tiles || tiles.length < 0x2200 || !dig || dig.length < 0x3200) return null;
  const bgPal = []; for (let i = 0; i < 16 * 16; i++) bgPal.push([0, 0, 0]);
  for (let i = 0; i < 16 * A.menuPals; i++) bgPal[i] = rgb(u16(rom, A.menuPal + 2 * i));
  for (let i = 0; i < 16; i++) bgPal[13 * 16 + i] = rgb(u16(rom, A.unkPal + 2 * i));
  const map = (a) => { const m = []; for (let i = 0; i < 32 * 20; i++) m.push(u16(rom, a + 2 * i)); return m; };
  const litPals = []; for (let i = 0; i < 5; i++) { const p = ptr(rom, S.litPals + 4 * i); if (p < 0) return null; litPals.push(rgb(u16(rom, p))); }
  const lightPals = []; for (let i = 0; i < 3; i++) { const p = ptr(rom, S.lightPals + 4 * i); if (p < 0) return null; lightPals.push(pal16(rom, p)); }
  const shinePals = []; for (let i = 0; i < 4; i++) { const p = ptr(rom, S.shinePals + 4 * i); if (p < 0) return null; shinePals.push(pal16(rom, p)); }
  const sprPal = {}; for (let i = 0; i < 8; i++) { const o = A.sprPals + 8 * i, p = ptr(rom, o); if (p < 0) return null; sprPal[u16(rom, o + 4)] = pal16(rom, p); }
  const sheet = (tag) => { for (let i = 0; i < 24; i++) { const o = A.sheets + 8 * i; if (u16(rom, o + 6) === tag) { const p = ptr(rom, o); return p < 0 ? null : rom.subarray(p, p + u16(rom, o + 4)); } } return null; };
  const syms = [], nums = [];
  for (let k = 0; k < 7; k++) syms.push(sheet(A.symTag + k));
  for (let k = 0; k < 10; k++) nums.push(sheet(A.numTag + k));
  if (syms.some((x) => !x) || nums.some((x) => !x)) return null;
  // the panel's templates: each one's frames, its OAM shape and size, its piece tables
  const tmpl = [];
  for (let t = 0; t < 26; t++) {
    const tp = ptr(rom, S.templates + 4 * t), op = ptr(rom, tp + 4);
    const shape = op >= 0 ? rom[op + 1] >> 6 : 0, size = op >= 0 ? rom[op + 3] >> 6 : 0;
    const tables = [], st = u32(rom, S.subtables + 4 * t);
    if (st) {
      const sp = st - 0x08000000;
      for (let k = 0; k < (t === 6 ? 2 : 1); k++) {
        const n = rom[sp + 8 * k], pp = ptr(rom, sp + 8 * k + 4), pieces = [];
        for (let j = 0; j < n && pp >= 0; j++) { const o = pp + 4 * j, b = u16(rom, o + 2); pieces.push({ x: (rom[o] << 24) >> 24, y: (rom[o + 1] << 24) >> 24, shape: b & 3, size: (b >> 2) & 3, tile: (b >> 4) & 1023 }); }
        tables.push(pieces);
      }
    }
    tmpl.push({ shape, size, tables, frames: DIG_IMAGES[t].map((o) => dig.subarray(o)) });
  }
  // Reel Time's pictures
  const rtg = dec(A.rtGfx); if (!rtg || rtg.length < 0x3600) return null;
  const rtWindow = []; for (let i = 0; i < 11 * 20; i++) rtWindow.push(u16(rom, A.rtWindow + 2 * i));
  const rtFrames = {};
  for (const [k, [t, n]] of Object.entries(A.rtTemplates)) {
    const it = ptr(rom, t + 12); if (it < 0) return null;
    const fr = []; for (let i = 0; i < n; i++) { const p = ptr(rom, it + 8 * i); if (p < 0) return null; fr.push(rom.subarray(p, p + u16(rom, it + 8 * i + 4))); }
    rtFrames[k] = fr;
  }
  for (let i = 0; i < 5; i++) (rtFrames.pika = rtFrames.pika || []).push(rtg.subarray(0x800 * i, 0x800 * (i + 1)));   // CreateReelTimePikachuSprite's offsets
  rtFrames.antennae = [rtg.subarray(0x2800)]; rtFrames.machine = [rtg.subarray(0x2b00)]; rtFrames.broken = [rtg.subarray(0x3000)];
  const rtPieces = {};
  for (const [k, t] of Object.entries(A.rtPieces)) {
    const n = rom[t], pp = ptr(rom, t + 4), pieces = [];
    for (let j = 0; j < n && pp >= 0; j++) { const o = pp + 4 * j, b = u16(rom, o + 2); pieces.push({ x: (rom[o] << 24) >> 24, y: (rom[o + 1] << 24) >> 24, shape: b & 3, size: (b >> 2) & 3, tile: (b >> 4) & 1023 }); }
    if (!pieces.length) return null;
    rtPieces[k] = pieces;
  }
  return { rtWindow, rtFrames, rtPieces, tiles, bgPal, menuMap: map(A.menuMap), infoMap: map(A.infoMap), reelBg: (() => { const t = new Uint8Array(64 * 32); for (let i = 0; i < 64; i++) t.set(rom.subarray(A.reelBg, A.reelBg + 32), 32 * i); return t; })() /* LoadReelBackground: its 32 bytes, 64 times */, litPals, lightPals, shinePals,
    sprPal, syms, nums, bolt: rom.subarray(A.bolt, A.bolt + 32), tmpl };
}
