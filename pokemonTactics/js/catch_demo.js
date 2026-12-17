// pokemonTactics/js/catch_demo.js -- THE CATCHING DEMONSTRATION (teach track; RULES.md "Teaching the catch"): what the ROM's own tutorial battle shows
// when a story script calls it (FireRed's old man in Viridian City: `special StartOldManTutorialBattle; waitstate`), played in the overworld: the wild
// Pokemon in the ROM picture window, the ROM's battle lines, the ROM ball thrown from the one who throws it, its wobbles, the click and the caught song.
// Pure ES module (browser + Node): no DOM, no clock, no randomness. NOTHING ROM-DERIVED IS WRITTEN HERE: offsets, opcodes and frame counts only.
//
//   demoMon(rom, ops)        -> { species, level, fn, table } | null   the Pokemon the ROM's tutorial routine creates, read from that routine's code
//   caughtSong(rom, addr)    -> the song number the ROM line at addr plays ({PLAY_BGM n}), or 0
//   demoStart(w, from)       -> the demo state (town.js ow.demo): w = the VM wait { kind: 'demo', species, level, item, song }, from = the thrower's id
//   demoFrame(d)             one frame (the timeline below); -> the step's message address the town should show, or 0
//   demoPress(d, msgDone)    A / B: a message step that has printed goes on
//   demoBall(d, from, to)    -> { x, y, frame } (screen pixels, the ball sprite's top-left) | null   from / to = { x, y } centres
//   DEMO_T                   the frame counts (site choice): the throw's are the battle's own (model.js CATCH_T)
//
// THE TIMELINE (the ROM's order: pokefirered battle_controller_oak_old_man.c + BattleScript_OldMan_Pokedude_CaughtMessage, as I recall them --
// INFERRED, not traced in this ROM's code):
//   appear  the wild Pokemon's picture and cry; the ROM line that names it (A)
//   what    the ROM line asking what the old man will do (goes on by itself: the old man chooses, nobody presses)
//   used    the ROM line naming the ball he used (goes on by itself)
//   throw   the ball flies from the thrower to the picture, the Pokemon goes into it, it drops, wobbles 3 times, clicks shut (the tutorial's catch is certain)
//   gotcha  the ROM caught line and the song that line plays (A) -> the demo ends and the ROM script goes on

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const fileOf = (rom, p) => (p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1);

export const DEMO_STEPS = Object.freeze(['appear', 'what', 'used', 'throw', 'gotcha']);
/** Site choice: frames a self-running line stays after it has printed; the throw's frames are the battle's own (model.js CATCH_T: the teach test checks
 *  they are equal; not imported, so the overworld does not load the battle model). */
export const DEMO_T = Object.freeze({ hold: 40, shakes: 3, fly: 20, drop: 8, wobble: 24, settle: 20 });
/** the throw's length in frames: flight, drop, the wobbles, the settle (the click on its first frame) */
export const throwLen = () => DEMO_T.fly + DEMO_T.drop + DEMO_T.shakes * DEMO_T.wobble + DEMO_T.settle;

/** The first literal a Thumb routine loads (ldr rN, [pc, #imm]) that points into the ROM, as a file offset; -1 none in the first `max` halfwords. */
function thumbRomLiteral(rom, fn, max = 24) {
  for (let i = 0; i < max; i++) {
    const h = u16(rom, fn + 2 * i);
    if ((h >> 11) !== 9) continue;                                         // 01001 ddd iiiiiiii: ldr rd, [pc, #i*4]
    const a = ((fn + 2 * i + 4) & ~3) + (h & 0xff) * 4, v = fileOf(rom, u32(rom, a));
    if (v >= 0) return v;
  }
  return -1;
}
/** The tutorial battle's Pokemon, from the ROM's code: the `special` command's handler (the script command table) loads the specials table; the
 *  tutorial special's routine opens with CreateMaleMon(&gEnemyParty[0], species, level) -- `movs r1, #species` and `movs r2, #level`. -> null when the
 *  code is not that shape (the demonstration is then not played: the script goes on as before). */
export function demoMon(rom, ops) {
  const D = ops && ops.catchDemo;
  if (!D || !rom) return null;
  const h = fileOf(rom, u32(rom, ops.cmdTable + 4 * D.specialCmd) & ~1);
  if (h < 0) return null;
  const table = thumbRomLiteral(rom, h);
  if (table < 0) return null;
  const fn = fileOf(rom, u32(rom, table + 4 * D.special) & ~1);
  if (fn < 0) return null;
  let species = -1, level = -1;
  for (let i = 0; i < 8; i++) {
    const x = u16(rom, fn + 2 * i);
    if ((x & 0xff00) === 0x2100 && species < 0) species = x & 0xff;         // movs r1, #imm8
    else if ((x & 0xff00) === 0x2200 && level < 0) level = x & 0xff;        // movs r2, #imm8
    if ((x & 0xf800) === 0xf000) break;                                      // the first bl: the call those arguments are for
  }
  if (!(species >= 1 && level >= 1 && level <= 100)) return null;
  return { species, level, fn, table };
}
/** {PLAY_BGM n} (control code ext + D.bgmCode, u16 n) in the ROM line at addr: the song the line starts; 0 none. */
export function caughtSong(rom, ops, addr) {
  const T = ops.textCodes, code = ops.catchDemo ? ops.catchDemo.bgmCode : -1;
  for (let e = addr, n = 0; e >= 0 && e < rom.length && n < 400; n++, e++) {
    const b = rom[e];
    if (b === T.end) break;
    if (b === T.ext) { if (rom[e + 1] === code) return u16(rom, e + 2); e += (T.extLen[rom[e + 1]] || 1); continue; }
    if (b === T.buf) e++;
  }
  return 0;
}

export function demoStart(w, from = -1) {
  return { species: w.species | 0, level: w.level | 0, item: w.item | 0, song: w.song | 0, text: { ...w.text }, from, step: 0, t: 0, n: 0, mon: true, sfx: null, sfxAt: 0 };
}
const MSG = { appear: 'appeared', what: 'what', used: 'used', gotcha: 'gotcha' };
/** One frame. Returns the message address the step shows (the town opens it when it changes), 0 for none. */
export function demoFrame(d, msgDone) {
  d.n++;
  const step = DEMO_STEPS[d.step];
  if (step === 'throw') {
    const T = DEMO_T, t = d.t, fly = T.fly, k = t - fly - T.drop;
    const sfx = (key) => { d.sfx = key; d.sfxAt = d.n; };
    if (t === 0) sfx('se_ball_throw');
    if (t === fly) d.mon = false;                                            // the Pokemon is drawn into the ball
    if (t === fly + T.drop - 1) sfx('se_ball_bounce');
    if (k >= 0 && k < T.shakes * T.wobble && k % T.wobble === 0) sfx('se_ball_wobble');
    if (k === T.shakes * T.wobble) sfx('se_ball_click');
    d.t++;
    if (d.t >= throwLen()) { d.step++; d.t = 0; }
    return 0;
  }
  if (msgDone) d.t++;
  if ((step === 'what' || step === 'used') && d.t >= DEMO_T.hold) { d.step++; d.t = 0; }
  return step && d.text[MSG[step]] ? d.text[MSG[step]] : 0;
}
/** A (or B) on a printed line: the steps that wait for the player go on; -> true when the demo is over. */
export function demoPress(d) {
  const step = DEMO_STEPS[d.step];
  if (step === 'appear' || step === 'what' || step === 'used') { d.step++; d.t = 0; return false; }
  if (step === 'gotcha') { d.step = DEMO_STEPS.length; return true; }
  return false;
}
export const demoOver = (d) => !d || d.step >= DEMO_STEPS.length;
/** The ball on screen: in flight an arc from `from` to `to` (the battle's arc, model.js 'ball'), then on `to`, dropping, wobbling, shut. */
export function demoBall(d, from, to) {
  const step = DEMO_STEPS[d.step];
  if (step === 'gotcha') return { x: to.x - 8, y: to.y - 8, frame: 0 };
  if (step !== 'throw') return null;
  const T = DEMO_T, t = d.t;
  if (t < T.fly) {
    const f = (t + 1) / T.fly;
    return { x: Math.round(from.x + (to.x - from.x) * f) - 8, y: Math.round(from.y + (to.y - from.y) * f - 24 * 4 * f * (1 - f)) - 8, frame: 0 };
  }
  const k = t - T.fly - T.drop, in1 = k >= 0 ? k % T.wobble : 0, w = k >= 0 && k < T.shakes * T.wobble;
  const dx = w && in1 < T.wobble / 2 ? [0, -1, -2, -1, 0, 1, 2, 1][(in1 >> 1) & 7] : 0;
  const dy = t < T.fly + T.drop ? -Math.max(0, 6 - (t - T.fly)) : 0;
  return { x: to.x - 8 + dx, y: to.y - 8 + dy, frame: 0 };
}
