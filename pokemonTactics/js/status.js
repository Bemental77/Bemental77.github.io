// pokemonTactics/js/status.js -- status conditions, secondary effects, drain / recoil and held berries on the tactics stage (RULES.md "Status").
// CORE module. Pure, no imports: the numbers are the Arena engine's own (engine_data.js E, engine_exec.js setStatus / secondary, engine.js canMove,
// engine_items.js berries), copied as values so the CORE rules suite can run this file from a scratch copy. Every function works on a sim State that
// sim.js has already cloned (it mutates units in place) and draws only through `R(n)` (sim.js rand on state.rng), so a replay draws the same numbers.
//
// Unit fields (sim.js createState fills the defaults): st (engine ST code, 0 = none), sc (sleep turns left / toxic counter), conf (confusion turns
// left, 0 = none), flinch (rules version 3: 1 = loses its counter to the attack that flinched it, cleared once that attack is over; version 2:
// loses its next phase), immune (ST codes its types and, rules version 3, its ability block; -1 = confusion), item + berry (units.js berryOf).
//
// When things happen (site choices: the ROM checks status at each move attempt; a phase is the tactics analogue of that attempt):
//   * at the START of a side's phase (upkeep, units in slot order): poison / toxic / burn / frostbite take HP, then sleep, freeze, flinch,
//     confusion and paralysis decide whether the unit may act this phase (a unit that may not is marked acted, as in the ROM's lost turn);
//   * a damaging hit: the target's berry, then the move's secondary effects at their ROM chances, then drain and recoil on the user;
//     a counter hit never flinches (it is a reaction, not a first move); (rules version 3) the defender's Shield Dust / Inner Focus and the
//     user's Serene Grace / Rock Head (combat.js abilityFlags) apply;
//   * (rules version 3) the counter: counterBlock says whether sleep, freeze or a flinch stops it; doubles says who strikes a second time;
//   * a status move (units.js kind 'status'): accuracy per target, then the status / confusion / stat drop; no counter answers it.

export const ST = Object.freeze({ NONE: 0, SLP: 1, PSN: 2, BRN: 3, FRZ: 4, PAR: 5, TOX: 6, FBT: 7 });
/** engine_data.js E (the engine's measured values). */
export const SE = Object.freeze({ sleepMin: 1, sleepSpan: 3, thawChance: 5, paraFullChance: 4, burnDiv: 16, psnDiv: 8, toxDiv: 16, fbtDiv: 16,
  confMin: 2, confSpan: 4, confSelfHitPct: 33, confRollSpan: 16 });
const STAGE_KEYS = ['atk', 'def', 'spa', 'spd', 'spe', 'acc', 'eva'];

const frac = (max, div) => Math.max(1, Math.floor(max / div));
const clamp6 = (v) => (v < -6 ? -6 : v > 6 ? 6 : v);

/** The defaults sim.js createState gives a unit that lacks them. */
export function statusDefaults(u) {
  if (!Number.isInteger(u.st)) u.st = 0;
  if (!Number.isInteger(u.sc)) u.sc = 0;
  if (!Number.isInteger(u.conf)) u.conf = 0;
  if (!Number.isInteger(u.flinch)) u.flinch = 0;
  if (!Array.isArray(u.immune)) u.immune = [];
  if (!Number.isInteger(u.item)) u.item = 0;
  if (u.berry === undefined) u.berry = null;
}

function faintIf(u, events) {
  if (u.hp > 0) return false;
  if (u.held) u.fellAt = u.cell;                             // [cx:rescue] a carrier: where it fell (sim.js -> rescue.js settle sets its unit down there)
  u.hp = 0; u.alive = false; u.cell = -1; u.st = 0; u.sc = 0; u.conf = 0; u.flinch = 0;
  events.push({ t: 'faint', unit: u.id });
  return true;
}

/** HP the holder's berry gives back once it is at half HP or less (Oran-type / Sitrus); eaten once. */
export function berryHp(u, events) {
  const b = u.berry;
  if (!u.alive || !b || !(b.heal || b.quarter) || u.hp * 2 > u.maxHp) return;
  const n = Math.min(u.maxHp - u.hp, b.quarter ? frac(u.maxHp, 4) : b.heal);
  const item = u.item;
  u.berry = null; u.item = 0;
  u.hp += n;
  events.push({ t: 'heal', unit: u.id, why: 'berry', item, amount: n, hp: u.hp });
}
function berryCure(u, events) {
  const b = u.berry;
  if (!u.alive || !b) return;
  if (u.st && b.cures && b.cures.indexOf(u.st) >= 0) {
    const st = u.st, item = u.item;
    u.st = 0; u.sc = 0; u.berry = null; u.item = 0;
    events.push({ t: 'cure', unit: u.id, st, item });
    return;
  }
  if (u.conf > 0 && b.conf) {
    const item = u.item;
    u.conf = 0; u.berry = null; u.item = 0;
    events.push({ t: 'cure', unit: u.id, st: -1, item });
  }
}

/** HP lost to something that is not a hit (residual, recoil, confusion): event `ev` gets damage + hp, then the faint or the berry. */
function lose(u, n, ev, events) {
  const d = Math.min(u.hp, Math.max(0, n | 0));
  u.hp -= d;
  events.push({ ...ev, damage: d, hp: u.hp });
  if (!faintIf(u, events)) berryHp(u, events);
}

/** Why `st` cannot be given to `t` ('already' | 'immune'), or null. */
export function statusBlock(t, st) {
  if (t.st) return 'already';
  if (t.immune && t.immune.indexOf(st) >= 0) return 'immune';
  return null;
}
/** Give `t` a major status (engine setStatus without abilities, weather or terrain). -> true when it took. */
export function setStatus(t, st, R, events, by) {
  if (!t.alive || statusBlock(t, st)) return false;
  t.st = st;
  t.sc = st === ST.SLP ? SE.sleepMin + R(SE.sleepSpan) : st === ST.TOX ? 1 : 0;
  events.push({ t: 'status', unit: t.id, st, by });
  berryCure(t, events);
  return true;
}
export function confuse(t, R, events, by) {
  if (!t.alive || t.conf > 0) return false;
  if (t.immune && t.immune.indexOf(-1) >= 0) { events.push({ t: 'fail', unit: t.id, why: 'immune', st: -1 }); return false; }   // (Own Tempo: units.js abilityBlocks)
  t.conf = SE.confMin + R(SE.confSpan);
  events.push({ t: 'confuse', unit: t.id, by });
  berryCure(t, events);
  return true;
}
/** Stat stages from a move on `t` (a drop on a foe, or the user's own change from a damaging move's secondary): one 'stat' event per stat. */
export function stages(t, fields, move, by, events) {
  for (const st of STAGE_KEYS) {
    if (!(st in fields)) continue;
    const before = t.stages[st] | 0, after = clamp6(before + fields[st]);
    t.stages[st] = after;
    events.push({ t: 'stat', unit: t.id, move, stat: st, delta: after - before, stage: after, by, want: fields[st] });
  }
}

/** After a damaging hit that connected (sim.js strike): the target's berry, the secondary effects, then drain and recoil on the user.
 *  `ab` (rules version 3, from combat.js's engine ability hooks): { shieldDust (the target takes no secondary effect), innerFocus (it cannot
 *  flinch), serene (the user's chances double), rockHead (the user takes no recoil) }. */
export function afterHit(att, def, m, dealt, counter, R, events, ab = null) {
  if (def.alive) berryHp(def, events);
  if (def.alive && m.fx) {
    for (const fx of m.fx) {
      const self = fx.k === 'stat' && !!fx.self;
      if (self ? !att.alive : !def.alive) continue;
      if (!self && ab && ab.shieldDust) continue;
      const chance = fx.chance === 0 ? 100 : ab && ab.serene ? Math.min(100, fx.chance * 2) : fx.chance;
      if (chance < 100 && R(100) >= chance) continue;
      if (fx.k === 'status') setStatus(def, fx.s, R, events, att.id);
      else if (fx.k === 'tri') { const r = R(3); setStatus(def, r === 0 ? ST.BRN : r === 1 ? ST.PAR : ST.FBT, R, events, att.id); }
      else if (fx.k === 'confuse') confuse(def, R, events, att.id);
      else if (fx.k === 'flinch') { if (!counter && def.side !== att.side && !(ab && ab.innerFocus)) def.flinch = 1; }
      else if (fx.k === 'stat') stages(self ? att : def, self ? fx.self : fx.foe, m.id, att.id, events);
    }
  }
  if (att.alive && m.drain && dealt > 0 && att.hp < att.maxHp) {
    const n = Math.min(att.maxHp - att.hp, Math.max(1, Math.floor(dealt * m.drain / 100)));
    att.hp += n;
    events.push({ t: 'heal', unit: att.id, why: 'drain', from: def.id, amount: n, hp: att.hp });
  }
  if (att.alive && m.recoil && dealt > 0 && !(ab && ab.rockHead)) lose(att, Math.max(1, Math.floor(dealt * m.recoil / 100)), { t: 'recoil', unit: att.id }, events);
}

/** A status move (kind 'status') on its targets: per target the fail check, then accuracy (a draw only under 100), then the effect. */
export function useStatus(u, m, targets, combat, R, events) {
  events.push({ t: 'smove', unit: u.id, target: targets[0].id, move: m.id, pp: m.pp });   // ('use' is the bag ITEM event)
  for (const d of targets) {
    if (!d.alive) continue;
    // the move's own immunity first (rules version 3: combat.statusImmune, the ROM engine's check -- a powder move on a Grass type, an Electric
    // status move on a Ground type), then the target's status / ability immunity
    const imm = combat.statusImmune ? combat.statusImmune(u, d, m.id) : null;
    const why = imm ? 'immune' : m.inflict ? statusBlock(d, m.inflict) : m.conf && d.conf > 0 ? 'already' : m.conf && d.immune && d.immune.indexOf(-1) >= 0 ? 'immune' : null;
    if (why) { events.push({ t: 'fail', unit: d.id, why, st: m.inflict || -1 }); continue; }
    if (m.foe && STAGE_KEYS.every((k) => !(k in m.foe) || (d.stages[k] | 0) <= -6)) { stages(d, m.foe, m.id, u.id, events); continue; }
    const hit = combat.accuracy ? combat.accuracy(u, d, m.id) : 100;
    if (hit < 100 && !(R(100) < hit)) { events.push({ t: 'miss', unit: u.id, target: d.id }); continue; }
    if (m.inflict) setStatus(d, m.inflict, R, events, u.id);
    else if (m.conf) confuse(d, R, events, u.id);
    else if (m.foe) stages(d, m.foe, m.id, u.id, events);
  }
}

/** Confusion's self-hit: combat.selfHit(unit, roll) when the combat has it (the engine's 40-power typeless hit), else 1/8 of max HP. */
function selfHitDamage(u, roll, combat) { return combat.selfHit ? combat.selfHit(u, roll) : frac(u.maxHp, 8); }

/** The start of `side`'s phase: residual damage, then who may act (units that may not are marked acted). */
export function upkeep(s, side, combat, R, events) {
  const mine = s.units.filter((u) => u.side === side && u.alive).sort((a, b) => a.slot - b.slot);
  for (const u of mine) {
    if (!u.alive) continue;
    if (u.st === ST.PSN) lose(u, frac(u.maxHp, SE.psnDiv), { t: 'hurt', unit: u.id, st: u.st }, events);
    else if (u.st === ST.TOX) { const n = Math.max(1, Math.floor(u.maxHp / SE.toxDiv) * u.sc); u.sc = Math.min(15, u.sc + 1); lose(u, n, { t: 'hurt', unit: u.id, st: u.st }, events); }
    else if (u.st === ST.BRN) lose(u, frac(u.maxHp, SE.burnDiv), { t: 'hurt', unit: u.id, st: u.st }, events);
    else if (u.st === ST.FBT) lose(u, frac(u.maxHp, SE.fbtDiv), { t: 'hurt', unit: u.id, st: u.st }, events);
    if (!u.alive) continue;
    const cant = (why) => { u.acted = true; events.push({ t: 'cant', unit: u.id, why }); };
    if (u.st === ST.SLP) {
      if (u.sc > 0) { u.sc -= 1; u.flinch = 0; cant('slp'); continue; }
      u.st = 0; events.push({ t: 'wake', unit: u.id });
    }
    if (u.st === ST.FRZ) {
      if (R(SE.thawChance) === 0) { u.st = 0; events.push({ t: 'thaw', unit: u.id }); } else { u.flinch = 0; cant('frz'); continue; }
    }
    if (u.flinch) { u.flinch = 0; cant('flinch'); continue; }
    if (u.conf > 0) {
      u.conf -= 1;
      if (u.conf === 0) events.push({ t: 'confend', unit: u.id });
      else if (R(100) < SE.confSelfHitPct) {
        const roll = R(SE.confRollSpan);
        u.acted = true;
        lose(u, selfHitDamage(u, roll, combat), { t: 'confhit', unit: u.id }, events);
        continue;
      }
    }
    if (u.st === ST.PAR && R(SE.paraFullChance) === 0) { cant('par'); continue; }
  }
}

/* ---- rules version 3: Speed in the exchange, and who may strike back (RULES.md "Speed" and "Counter") ---- */
/** The stage ratio of a battle stat (engine_data.js STAT_STAGE_RATIOS: (2+s)/2 up, 2/(2-s) down). */
export function stageMul(v, s) { const g = s < -6 ? -6 : s > 6 ? 6 : s | 0; return g >= 0 ? Math.floor((v * (2 + g)) / 2) : Math.floor((v * 2) / (2 - g)); }
/** The unit's effective Speed: its Speed stat at its Speed stage, quartered while paralysed (the ROM's Gen III rule). */
export function effSpe(u) {
  const v = stageMul((u.stats && u.stats.spe) | 0, (u.stages && u.stages.spe) | 0);
  return u.st === ST.PAR ? Math.floor(v / 4) : v;
}
/** FOLLOW-UP (Fire Emblem's double attack, site choice): a unit whose effective Speed is at least 1.5 times the other's (and higher) strikes twice in
 *  the exchange -- its attack, or its counter, once more after the counter. */
export function doubles(a, d) { const x = effSpe(a), y = effSpe(d); return x > y && x * 2 >= y * 3; }
/** Why `u` cannot strike back at all ('slp' | 'frz' | 'flinch'), or null: asleep and frozen units never counter; a unit flinched by the attack it
 *  is answering loses that counter (the attacker moved first, as a flinch needs). Paralysis (1 in 4) and confusion (its self-hit) are rolled. */
export function counterBlock(u) {
  if (u.st === ST.SLP) return 'slp';
  if (u.st === ST.FRZ) return 'frz';
  if (u.flinch) return 'flinch';
  return null;
}
