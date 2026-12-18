// pokemonTactics/js/daynight.js -- DAY AND NIGHT (RULES.md "Day and night"): the Johto overworld's light by the device's hour, outdoors only.
//
//   The time of day is SoulGold's own block of the device's local hour (wild_ow.js timeOfDay: 0 morning 4:00-9:59, 1 day 10:00-19:59, 3 night
//   20:00-3:59), the same block that picks the ROM's wild tables. The ROM's own lighting code is not run: the colours below are this site's
//   (SITE CHOICE), laid over the map, its people and the player, never over the message box or a menu. Kanto (Ultra Violet, a FireRed hack: no
//   clock) is never tinted.
//
//   TINT[tod]                 -> [r, g, b] multipliers out of 256 (no entry: no tint)
//   tintOf(tod)               -> that entry, or null
//   tintFrame(rgba, tod)      -> rgba multiplied in place by the tint (pure on its input; returns it)
// Pure ES module: no DOM, no clock.

export const TINT = Object.freeze({
  0: Object.freeze([256, 236, 212]),     // morning: a warm light
  3: Object.freeze([132, 148, 216]),     // night: dark and blue
});

export function tintOf(tod) { return Object.prototype.hasOwnProperty.call(TINT, tod) ? TINT[tod] : null; }

export function tintFrame(rgba, tod) {
  const t = tintOf(tod);
  if (!t || !rgba) return rgba;
  const [r, g, b] = t;
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = (rgba[i] * r) >> 8;
    rgba[i + 1] = (rgba[i + 1] * g) >> 8;
    rgba[i + 2] = (rgba[i + 2] * b) >> 8;
  }
  return rgba;
}
