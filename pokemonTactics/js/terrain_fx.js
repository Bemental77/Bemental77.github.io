// pokemonTactics/js/terrain_fx.js -- TERRAIN BONUSES (Fire Emblem's DEF / AVO by tile), read off the terrain class terrain.js already derives from
// the ROM's behaviour byte (MB_GRASS / MB_SAND / MB_WATER) and the ROM's elevation. SITE RULES (RULES.md "Terrain bonuses").
//
//   terrainFx(state, def, att, typesOf) -> { cls, def, avo, key }   what the cell `def` stands on gives it against `att` (att may be null: the cell alone)
//     def  whole percent of the damage taken off (the "DEF" column)      avo  whole points taken off the attacker's HIT (the "AVO" column)
//     key  the terrain window's word key: txGrass txSand txWater txHigh txFlat
//   cellFx(state, cell, unit, typesOf)                -> the same for a unit (or null: no unit) standing on `cell`, no attacker (the terrain window)
//   applyFx(f, fx)                                    -> a combat forecast with the bonus applied: DMG scaled by (100 - def) %, HIT minus avo (clamped 0..100)
//
// typesOf(unit) -> the unit's ROM type NAMES ('Bug', 'Grass', ...): combat.js passes the pack's. Flying units get no terrain bonus (Fire Emblem's rule).
// Pure ES module: no DOM, no clock, no randomness. NOTHING ROM-DERIVED IS WRITTEN HERE: class names and site numbers only.

export const FX = Object.freeze({
  grass: Object.freeze({ def: 10, avo: 15, typeAvo: 5, avoTypes: Object.freeze(['Bug', 'Grass']) }),
  sand: Object.freeze({ def: 0, avo: 5, typeDef: 10, defTypes: Object.freeze(['Ground', 'Rock', 'Steel']) }),
  water: Object.freeze({ def: 0, avo: 10, typeAvo: 20, avoTypes: Object.freeze(['Water']) }),
  high: Object.freeze({ def: 10, avo: 10 }),
});
const KEY = Object.freeze({ grass: 'txGrass', sand: 'txSand', water: 'txWater', high: 'txHigh', flat: 'txFlat' });

/** Elevations 0 and 15 are the ROM's "any level" values (terrain.js elevOk): they are never higher or lower than anything. */
const real = (e) => Number.isInteger(e) && e !== 0 && e !== 15;
const flying = (u) => !!(u && u.traits && u.traits.flying);

function fxAt(state, cell, unit, att, typesOf) {
  const t = state && state.terrain;
  const cls = t && cell >= 0 && cell < t.cls.length ? t.cls[cell] : 'ground';
  const out = { cls, def: 0, avo: 0, key: KEY.flat };
  if (cls === 'grass' || cls === 'sand' || cls === 'water') out.key = KEY[cls];
  if (unit && flying(unit)) return out;                              // Flying: no terrain bonus (the word still names the cell)
  const types = unit && typesOf ? typesOf(unit) || [] : [];
  const R = FX[cls];
  if (R) {
    out.def += R.def; out.avo += R.avo;
    if (R.avoTypes && types.some((x) => R.avoTypes.includes(x))) out.avo += R.typeAvo;
    if (R.defTypes && types.some((x) => R.defTypes.includes(x))) out.def += R.typeDef;
  }
  // high ground: the defender's cell is HIGHER than the attacker's (ROM elevation). The +10 AVO is the attacker's -10 HIT from below.
  if (att && t && real(t.e[cell]) && att.cell >= 0 && real(t.e[att.cell]) && t.e[cell] > t.e[att.cell]) {
    out.def += FX.high.def; out.avo += FX.high.avo;
    if (out.key === KEY.flat) out.key = KEY.high;
  }
  return out;
}

export function terrainFx(state, def, att, typesOf) { return fxAt(state, def ? def.cell : -1, def, att, typesOf); }
export function cellFx(state, cell, unit, typesOf) { return fxAt(state, cell, unit, null, typesOf); }

/** A combat.js forecast with the terrain bonus in it. A move that cannot miss (hitPct 100 from accuracy 0) is still a sure hit: AVO does not apply. */
export function applyFx(f, fx, sureHit) {
  if (!fx || (!fx.def && !fx.avo)) return f;
  const dmg = (d) => (d > 0 ? Math.max(1, Math.floor((d * (100 - fx.def)) / 100)) : d);
  const hitPct = sureHit ? f.hitPct : Math.max(0, Math.min(100, f.hitPct - fx.avo));
  return { ...f, min: dmg(f.min), max: dmg(f.max), critMin: dmg(f.critMin), critMax: dmg(f.critMax), hitPct, terrain: { def: fx.def, avo: sureHit ? 0 : fx.avo } };
}
/** The same scaling for one resolved hit's damage. */
export function fxDamage(d, fx) { return fx && fx.def && d > 0 ? Math.max(1, Math.floor((d * (100 - fx.def)) / 100)) : d; }
