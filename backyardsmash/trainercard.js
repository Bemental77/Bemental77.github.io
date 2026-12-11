// trainercard.js - THE TRAINER CARD of a profile: what a profile says about the player beyond the name and the avatar (profile.card). Mirrors pokemonarena/js/trainer_card.js.
//
//   card = {
//     made:    boolean       the player finished the card screen for this profile (earns the CARD trophy)
//     look:    int | null    the costume (colour set) the avatar kid wears on the card, 0..99 (null = the profile's own pick for that kid)
//     bg:      int | null    the card's background colour, an index of CARD_BGS (null = the first)
//     trim:    int | null    the card's trim colour, an index of CARD_TRIMS (null = the first)
//     partner: string | null the partner kid (a kid id kidNN): the favourite shown beside the avatar (null = the favourite kid, else none)
//     trophy:  string | null OPTIONAL: the trophy the card shows, an id of trophies.js. Only the SHAPE is checked here; trophies.js shownTrophy decides whether it shows (only while earned).
//   }
// null always means "not chosen": every reader falls back to the default it had before. Unknown keys inside `card` are kept by profiles.js (card._unknown) so a newer build's card survives.
// Pure ES module: no DOM, no storage, no clock.

export const CARD_KEYS = Object.freeze(['made', 'look', 'bg', 'trim', 'partner', 'trophy']);
export const CARD_TROPHY_RE = /^[a-z0-9_]{1,24}$/;
export const CARD_KID_RE = /^kid(\d{2})$/;
export const KID_COUNT = 67;
export const CARD_BGS = Object.freeze([
  { name: 'Grass', c: '#007400' }, { name: 'Sky', c: '#6c80d4' }, { name: 'Sunset', c: '#844428' }, { name: 'Night', c: '#0000bc' },
  { name: 'Brick', c: '#9c0808' }, { name: 'Royal', c: '#2910f7' }, { name: 'Slate', c: '#607878' }, { name: 'Turf', c: '#00a700' },
]);
export const CARD_TRIMS = Object.freeze([
  { name: 'Gold', c: '#f8cc08' }, { name: 'Silver', c: '#d0cccc' }, { name: 'White', c: '#f8f8f8' }, { name: 'Lime', c: '#50a814' },
  { name: 'Tan', c: '#e0a864' }, { name: 'Rose', c: '#fc7474' }, { name: 'Sky blue', c: '#68d0f4' }, { name: 'Red', c: '#fc0000' },
]);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isKid = (v) => typeof v === 'string' && CARD_KID_RE.test(v) && +v.slice(3) >= 1 && +v.slice(3) <= KID_COUNT;

export function emptyCard() { return { made: false, look: null, bg: null, trim: null, partner: null }; }

/** One field's problem, or null. */
export function cardFieldIssue(key, v) {
  switch (key) {
    case 'made': return typeof v === 'boolean' ? null : 'made must be true or false';
    case 'look': return v === null || isInt(v, 0, 99) ? null : 'look must be null or a costume number 0..99';
    case 'bg': return v === null || isInt(v, 0, CARD_BGS.length - 1) ? null : 'bg must be null or 0..' + (CARD_BGS.length - 1);
    case 'trim': return v === null || isInt(v, 0, CARD_TRIMS.length - 1) ? null : 'trim must be null or 0..' + (CARD_TRIMS.length - 1);
    case 'partner': return v === null || isKid(v) ? null : 'partner must be null or a kid id (kid01..kid67)';
    case 'trophy': return v === null || (typeof v === 'string' && CARD_TROPHY_RE.test(v)) ? null : 'trophy must be null or a trophy id';
    default: return 'unknown card key ' + key;
  }
}
/** Repair: a field that is missing or wrong becomes its empty value (an optional key that is wrong is left out). -> { card, repaired:[key] } */
export function repairCard(input) {
  const src = isObj(input) ? input : {}, card = emptyCard(), repaired = [];
  for (const k of CARD_KEYS) {
    const has = Object.prototype.hasOwnProperty.call(src, k);
    if (k === 'trophy') { if (has && !cardFieldIssue(k, src[k]) && src[k] !== null) card.trophy = src[k]; else if (has && src[k] !== null) repaired.push(k); continue; }
    if (has && !cardFieldIssue(k, src[k])) card[k] = src[k]; else if (has || isObj(input)) repaired.push(k);
  }
  return { card, repaired };
}
/** A patch for a card: only CARD_KEYS, each valid. -> { ok:true, patch } | { ok:false, key, message } */
export function checkCardPatch(patch) {
  if (!isObj(patch)) return { ok: false, key: null, message: 'a card patch is an object' };
  const out = {};
  for (const k of Object.keys(patch)) {
    if (!CARD_KEYS.includes(k)) return { ok: false, key: k, message: 'unknown card key ' + k };
    const why = cardFieldIssue(k, patch[k]);
    if (why) return { ok: false, key: k, message: why };
    out[k] = patch[k];
  }
  return { ok: true, patch: out };
}
/** The card of a profile as a reader should see it (always the empty card's keys; `trophy` only when well formed). Never throws. */
export function cardOf(profile) { return repairCard(profile && isObj(profile.card) ? profile.card : null).card; }
export const isMade = (profile) => cardOf(profile).made === true;
/** the colours a card is drawn in */
export function cardColors(card) { const c = card || {}; return { bg: CARD_BGS[c.bg == null ? 0 : c.bg] || CARD_BGS[0], trim: CARD_TRIMS[c.trim == null ? 0 : c.trim] || CARD_TRIMS[0] }; }
