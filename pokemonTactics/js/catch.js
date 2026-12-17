// pokemonTactics/js/catch.js -- CATCHING (RULES.md "Catching"): the THROW command's rules, the Gen III catch formula and the wild Pokemon's flight.
// CORE module (CONTRACT.md section 8, rules version 3): pure, no DOM, no clock, no storage, no randomness of its own. The draws are sim.js rand on
// state.rng (handed in), so a replay shows the same shakes. NOTHING ROM-DERIVED IS WRITTEN HERE: ball ids, rules and integer formulas only.
//
//   BALL                                 the ROM's ball ids (an item record's secondaryId, +6 of the SoulGold item record; read by combat.ball)
//   isqrt(n)                             integer square root (the same result everywhere)
//   ballMul(ball, ctx)                   -> x10 multiplier ('master' for the Master Ball)
//   catchOdds({ rate, maxHp, hp, st, mul, pins, capRate })   -> the "odds" byte of Cmd_handleballthrow (>= 1)
//   shakeY(odds)                         -> Y: one shake check passes when rand(65536) < Y
//   chanceOf(odds)                       -> { certain, num, den, pct, under1 }  (Y/65536)^4, the percentage rounded down
//   inThrowRange(a, b, W)                -> Manhattan 1..2
//   pinsOf(s, target, W)                 -> living player units next to the target (the thrower too, when it stands next to it)
//   forecast(s, thrower, target, ballItem, combat)   -> { ok, why, ball, odds, mul, pins, hpPart, stPart, chance } (no draw)
//   doThrow(s, u, cmd, combat, rand, events, SimError)   THE THROW (sim.js case 'throw'); [ballblock] at a trainer's Pokemon: the ROM's block
//   blockOn(s)                           [ballblock] is the rule feature 'ballblock' on in state s
//   fleeCheck(s, rand, events)           at the start of the wild side's phase: a wild unit at 1/4 HP or less with no player unit next to it flees on 1/2
//
// The formula (Emerald's Cmd_handleballthrow integer order; the expansion's; INFERRED from the decomp, not traced in this ROM's code):
//   odds = floor(floor(catchRate * mul / 10) * (3 * maxHp - 2 * hp) / (3 * maxHp))
//   sleep / freeze: odds *= 2;  poison / burn / paralysis / toxic / frostbite: odds = floor(odds * 15 / 10)
//   PIN (site twist): odds = floor(odds * (10 + 2 * min(pins, 4)) / 10)
//   odds = max(odds, 1)      (the Gen III / IV clamp)
//   odds > 254 or the Master Ball -> caught, else Y = floor(1048560 / isqrt(isqrt(floor(16711680 / odds)))) and up to 4 checks rand(65536) < Y,
//   stopping at the first failure; 4 = caught.

/** The ROM's ball ids (SoulGold item record +6 for pocket 3; checked against the ROM by tools/pokemonTactics_catch_test.mjs). */
export const BALL = Object.freeze({ STRANGE: 0, POKE: 1, GREAT: 2, ULTRA: 3, MASTER: 4, PREMIER: 5, HEAL: 6, NET: 7, NEST: 8, DIVE: 9, DUSK: 10, TIMER: 11,
  QUICK: 12, REPEAT: 13, LUXURY: 14, LEVEL: 15, LURE: 16, MOON: 17, FRIEND: 18, LOVE: 19, FAST: 20, HEAVY: 21, DREAM: 22, SAFARI: 23, SPORT: 24, PARK: 25,
  BEAST: 26, CHERISH: 27 });
/** Throw range (site choice, the reach of FFT's Throw Item): Manhattan distance 1..2 from where the thrower stands. Elevation is ignored. */
export const THROW_MIN = 1, THROW_MAX = 2;
/** At most this many pins count (each +20 %). */
export const PIN_MAX = 4;
/** A wild unit flees at or below 1/FLEE_FRAC of its HP (and on a 1-in-FLEE_ODDS draw). */
export const FLEE_FRAC = 4, FLEE_ODDS = 2;

export function isqrt(n) {
  n = Math.floor(n);
  if (!(n > 0)) return 0;
  let x = Math.floor(Math.sqrt(n));
  while (x * x > n) x--;
  while ((x + 1) * (x + 1) <= n) x++;
  return x;
}

/**
 * The ball's multiplier x10. ctx = { types: string[] (the target's ROM type names), water: bool (the target stands on a water cell), level, throwerLevel,
 * turn (tactics rounds), dex: bool (the species is already caught), dark: bool (a cave / tower map), baseSpe }.
 */
export function ballMul(ball, ctx = {}) {
  const ty = (ctx.types || []).map((t) => String(t).toLowerCase());
  switch (ball) {
    case BALL.MASTER: return 'master';
    case BALL.GREAT: return 15;
    case BALL.ULTRA: return 20;
    case BALL.SAFARI: return 15;
    case BALL.NET: return ty.includes('water') || ty.includes('bug') ? 30 : 10;
    case BALL.DIVE: return ctx.water ? 35 : 10;
    case BALL.NEST: return (ctx.level | 0) < 40 ? Math.max(10, 40 - (ctx.level | 0)) : 10;
    case BALL.REPEAT: return ctx.dex ? 30 : 10;
    case BALL.TIMER: return Math.min(40, (ctx.turn | 0) + 10);
    case BALL.QUICK: return (ctx.turn | 0) === 1 ? 40 : 10;
    case BALL.DUSK: return ctx.dark ? 35 : 10;
    case BALL.LEVEL: {
      const a = ctx.throwerLevel | 0, d = ctx.level | 0;
      return a >= 4 * d ? 80 : a >= 2 * d ? 40 : a > d ? 20 : 10;
    }
    case BALL.FAST: return (ctx.baseSpe | 0) >= 100 ? 40 : 10;
    default: return 10;
  }
}
/** Level and Fast Ball multiply the catch RATE, which is capped at 255 (HGSS). */
export const capsRate = (ball) => ball === BALL.LEVEL || ball === BALL.FAST;

/** Status multiplier: engine ST codes 1 sleep, 4 freeze -> x2; 2 poison, 3 burn, 5 paralysis, 6 toxic, 7 frostbite -> x1.5. */
export function catchOdds({ rate, maxHp, hp, st = 0, mul, pins = 0, capRate = false }) {
  let a = Math.floor(((rate | 0) * mul) / 10);
  if (capRate) a = Math.min(255, a);
  const M = Math.max(1, maxHp | 0), H = Math.max(0, Math.min(M, hp | 0));
  let odds = Math.floor((a * (3 * M - 2 * H)) / (3 * M));
  if (st === 1 || st === 4) odds *= 2;
  else if (st > 0) odds = Math.floor((odds * 15) / 10);
  const p = Math.max(0, Math.min(PIN_MAX, pins | 0));
  odds = Math.floor((odds * (10 + 2 * p)) / 10);
  return Math.max(1, odds);
}
export function shakeY(odds) { return Math.floor(1048560 / isqrt(isqrt(Math.floor(16711680 / Math.max(1, odds))))); }
/** The exact chance (Y/65536)^4 (BigInt: the percentage is rounded DOWN, never up). certain: odds > 254 or the Master Ball. */
export function chanceOf(odds, master = false) {
  if (master || odds > 254) return { certain: true, num: '1', den: '1', pct: 100, under1: false };
  const Y = BigInt(shakeY(odds)), num = Y * Y * Y * Y, den = 1n << 64n;
  const pct = Number((100n * num) / den);
  return { certain: false, num: String(num), den: String(den), pct, under1: pct === 0 && num > 0n, y: Number(Y) };
}

export const dist = (a, b, W) => Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
export function inThrowRange(a, b, W) { const d = dist(a, b, W); return d >= THROW_MIN && d <= THROW_MAX; }
/** The living units of the player's side (side 0) on one of the four cells next to the target. */
export function pinsOf(s, target, W) {
  let n = 0;
  for (const u of s.units) if (u.alive && u.side === 0 && u.cell >= 0 && dist(u.cell, target.cell, W) === 1) n++;
  return n;
}
/** A catchable unit: the foe side's wild Pokemon (u.wild: a wild battle's, or a story map's extra wild ones). */
export const isWild = (u) => !!(u && u.side === 1 && u.wild);

/** The multiplier context of a throw from `u` at `t` (no draw). */
function ctxOf(s, u, t, combat) {
  const info = combat.catchInfo ? combat.catchInfo(t) : {};
  return { info, ctx: { types: info.types || [], water: !!(s.terrain && s.terrain.cls && s.terrain.cls[t.cell] === 'water'), level: t.level | 0, throwerLevel: u.level | 0,
    turn: s.turn | 0, dex: Array.isArray(s.dex) && s.dex.indexOf(t.species) >= 0, dark: !!s.dark, baseSpe: info.baseSpe | 0 } };
}
/**
 * What a throw would do, without drawing: the forecast window and the sim's own checks share it.
 * -> { ok, why: null | 'item-off' | 'not-wild' | 'out-of-range' | 'barred' | 'no-unit', ball, mul, odds, pins, chance }
 */
export function forecast(s, u, t, item, combat) {
  const W = s.terrain.w;
  const ball = combat.ball ? combat.ball(item) : -1;
  if (!(Number.isInteger(ball) && ball >= 0)) return { ok: false, why: 'item-off' };
  if (!t || !t.alive || t.side === u.side) return { ok: false, why: 'no-unit' };
  if (!isWild(t)) return { ok: false, why: 'not-wild', ball };
  if (!inThrowRange(u.cell, t.cell, W)) return { ok: false, why: 'out-of-range', ball };
  if (Array.isArray(s.barred) && s.barred.indexOf(t.species) >= 0) return { ok: false, why: 'barred', ball };
  const { info, ctx } = ctxOf(s, u, t, combat);
  const mul = ballMul(ball, ctx), pins = pinsOf(s, t, W);
  if (mul === 'master') return { ok: true, why: null, ball, mul, odds: 255, pins, chance: chanceOf(255, true), rate: info.rate | 0 };
  const odds = catchOdds({ rate: info.rate | 0, maxHp: t.maxHp, hp: t.hp, st: t.st | 0, mul, pins, capRate: capsRate(ball) });
  return { ok: true, why: null, ball, mul, odds, pins, chance: chanceOf(odds), rate: info.rate | 0 };
}

/** THE THROW. cmd = { t: 'throw', unit, item, target }. Spends the ball (only a legal throw spends it), draws the shakes, and on a catch takes the
 *  target off the board (alive false, cell -1, caught true: not a faint, so no EXP and no drop) into s.caught. */
export function doThrow(s, u, cmd, combat, rand, events, SimError) {
  const id = cmd.item;
  if (!s.bag || !Number.isInteger(id) || !((s.bag[id] | 0) > 0)) throw new SimError('no-item', u.id + ' item ' + id);
  const t = s.units.find((x) => x.id === cmd.target) || null;
  // [ballblock] begin -- the rule feature 'ballblock': a trainer's Pokemon in reach blocks the ball (the ROM: the ball is spent, the turn is spent)
  if (blockOn(s) && t && t.alive && t.side !== u.side && !isWild(t)) {
    const ball = combat.ball ? combat.ball(id) : -1;
    if (!(Number.isInteger(ball) && ball >= 0)) throw new SimError('item-off', u.id + ' item ' + id);
    if (!inThrowRange(u.cell, t.cell, s.terrain.w)) throw new SimError('out-of-range', u.id + ' -> ' + String(cmd.target));
    s.bag[id] = (s.bag[id] | 0) - 1;
    if (s.bag[id] <= 0) delete s.bag[id];
    events.push({ t: 'throw', unit: u.id, target: t.id, item: id, ball, odds: 0, shakes: 0, caught: false, blocked: true });
    return;
  }
  // [ballblock] end
  const f = forecast(s, u, t, id, combat);
  if (!f.ok) throw new SimError(f.why === 'no-unit' ? 'bad-target' : f.why, u.id + ' -> ' + String(cmd.target));
  s.bag[id] = (s.bag[id] | 0) - 1;
  if (s.bag[id] <= 0) delete s.bag[id];
  let shakes = 4;
  if (!f.chance.certain) { const Y = shakeY(f.odds); shakes = 0; while (shakes < 4 && rand(65536) < Y) shakes++; }
  const caught = shakes === 4;
  events.push({ t: 'throw', unit: u.id, target: t.id, item: id, ball: f.ball, odds: f.odds, shakes, caught });
  if (caught) {
    if (!s.caught) s.caught = [];
    s.caught.push({ species: t.species, level: t.level, hp: f.ball === BALL.HEAL ? t.maxHp : t.hp, maxHp: t.maxHp, held: t.item | 0, ball: f.ball, item: id, by: u.id, unit: t.id });
    t.alive = false; t.cell = -1; t.caught = true;
    t.st = 0; t.sc = 0; t.conf = 0; t.flinch = 0;
  }
}

/** [ballblock] the rule feature 'ballblock' is on in state `s` (a battle saved without it keeps the old rule: a trainer's Pokemon is not-wild). */
export const blockOn = (s) => !!(s && Array.isArray(s.feat) && s.feat.indexOf('ballblock') >= 0);

/** At the start of the wild side's (side 1) phase, in unit order: a wild unit at or below 1/4 HP with no player unit next to it flees on rand(2) = 0. */
export function fleeCheck(s, rand, events) {
  const W = s.terrain.w;
  for (const u of s.units) {
    if (!u.alive || !isWild(u) || u.cell < 0) continue;
    if (!(u.hp * FLEE_FRAC <= u.maxHp)) continue;
    if (pinsOf(s, u, W) > 0) continue;
    if (rand(FLEE_ODDS) !== 0) continue;
    events.push({ t: 'flee', unit: u.id, cell: u.cell });
    u.alive = false; u.cell = -1; u.fled = true;
    u.st = 0; u.sc = 0; u.conf = 0; u.flinch = 0;
  }
}
