// pokemonarena/js/trainer_card.js -- THE TRAINER CARD: what a profile says about the trainer beyond the name and the portrait (profile schema 7, `profile.card`).
//
// The owner (2026-11-18): "when a person navigates to the page, they are greeted with the pokemon arena app and asked to create a profile - we need an entire profile creation
// suite, avatar, battle figure, nick name, everything". The owner (2026-12-05): "we can add custimization of the characters, avatars, backgrounds - hairstyles - everything with the
// account and appearance is customizeable". The NAME is `profile.trainerName` and the PORTRAIT is `profile.avatar` (both schema 1). Everything else lives here, in ONE object:
//
//   card = {
//     made:     boolean          the player finished the NEW TRAINER screens for this profile (a profile from before schema 6 is false: the hub offers the screens again, pre-filled)
//     look:     string | null    how the trainer walks around in the Trainer Center: a look code of center_look.js ('w' + six base-36 digits = a ROM overworld graphics id; Contract 4)
//     front:    int | null       the BATTLE FIGURE others see: a ROM trainer FRONT picture index (speciesgfx.js trainerFront); trainer_figures.js says which ones a battle can show
//     back:     int | null       the battle figure the player sees from behind in their own battles: a back FIGURE index, 0..255: 0..7 the ROM's back pictures, 8 and up those pictures in other ROM palettes (trainer_figures.js backChoices says which)
//     partner:  int | null       the favourite Pokemon: a species id (the hub's title screen shows it, the card shows it). Whether this ROM has the species is the pack's business
//     trophy:   string | null    OPTIONAL (absent = null; 2026-12-05, INAPP.md TROPHIES): the trophy the card shows, an id of trophies.js. Only its SHAPE is checked here; trophies.js
//                                shownTrophy decides whether it is shown (only while earned). It is optional so that a schema-6 card without it is still complete (it came without a
//                                schema bump, so a schema 6 card may hold it; schema 7 keeps it exactly so: optional, and the empty card leaves it out)
//   -- schema 7 --
//     paint:    int | null       the look's COLOURS: a ROM overworld sprite palette TAG the look is drawn in (look_paint.js paints(gfx) says which a look can take)
//     hair:     int | null       the look's HAIR colour: a ROM colour ramp, tag * 16 + first slot (look_paint.js dyes())
//     cardBg:   int | null       the TRAINER CARD's background: a ROM battle environment record (battle_ui.js envBackground; trainer_ctl.js bgChoices says which are offered)
//     battleBg: int | null       the background of the player's own battles (CPU, team, Tower): a ROM battle environment the ROM's battle code draws
//   }
//
// null always means "not chosen": every reader falls back to the default it had before (the first avatar, the ROM's default back picture, the day's mascot, the look's own colours,
// the party-menu teal behind the card, the battle's own pick of background, no trophy ...). WHICH values exist is the ROM's business, never this file's: here only the SHAPE is checked,
// as profile.js checks `avatar`. A value the ROM does not have is drawn as null would be. Unknown keys inside `card` are kept by profile.js in `card._unknown` (the bag convention of
// every other block), so a newer build's card survives a round trip through this one. The other way round: a key of CARD_KEYS_LATE that an OLDER build filed there (it did not know
// it) is taken back out by profile.js when the card as stored holds no value of its own for it, so the choice is not stranded in the bag; and it is taken back with the player's LAST
// choice of it (the newest revision in the store's history that held it), not the bag's, which is the FIRST one that build filed (profile.js lateCardValue).
//
// Pure ES module (browser + Node): no DOM, no ROM, no clock, no storage, no randomness.

/** The keys of a card, in the order they are written. */
export const CARD_KEYS = Object.freeze(['made', 'look', 'front', 'back', 'partner', 'trophy', 'paint', 'hair', 'cardBg', 'battleBg']);
/** The keys a card MAY leave out (absent reads as null; the empty card does not hold them). */
export const CARD_OPTIONAL_KEYS = Object.freeze(['trophy']);
/** The keys a schema 6 card has (`trophy` optional: it came without a schema bump); profile.js MIGRATIONS[6] adds the others, null. */
export const CARD_KEYS_V6 = Object.freeze(['made', 'look', 'front', 'back', 'partner', 'trophy']);
/** The keys the card's FIRST build did not know (it had made, look, front, back, partner): `trophy` (no schema bump, so a schema 6 build from before it reads a card holding it and
 *  files it under card._unknown as any unknown key) and the schema 7 keys. profile.js normalizeProfile takes such a key back out of card._unknown when the card has no value of its own for it. */
export const CARD_KEYS_LATE = Object.freeze(['trophy', 'paint', 'hair', 'cardBg', 'battleBg']);
/** A look code (center_look.js LOOK_RE, repeated here so this file imports nothing). */
export const CARD_LOOK_RE = /^w[0-9a-z]{6}$/;
/** A trophy id (trophies.js TROPHY_ID_RE, repeated here so this file imports nothing). */
export const CARD_TROPHY_RE = /^[a-z0-9_]{1,24}$/;
/** The largest picture index / species id / palette tag / ramp code / background a card may name (the ROM decides which exist). */
export const CARD_LIMITS = Object.freeze({ front: 255, back: 255, partner: 65535, paint: 0xffff, hair: 0xfffff, cardBg: 255, battleBg: 255 });

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const intOrNull = (k, v) => (v === null || isInt(v, 0, CARD_LIMITS[k]) ? null : k + ' must be null or a whole number 0..' + CARD_LIMITS[k]);

/** The card of a profile that has chosen nothing yet (MIGRATIONS[5] gives it to every profile from before schema 6; MIGRATIONS[6] adds the schema 7 keys, null, to a v6 card). */
export function emptyCard() { return { made: false, look: null, front: null, back: null, partner: null, paint: null, hair: null, cardBg: null, battleBg: null }; }

/** One field's problem, or null. `key` is one of CARD_KEYS. */
export function cardFieldIssue(key, v) {
  switch (key) {
    case 'made': return typeof v === 'boolean' ? null : 'made must be true or false';
    case 'look': return v === null || (typeof v === 'string' && CARD_LOOK_RE.test(v)) ? null : 'look must be null or a look code (w + six base-36 digits)';
    case 'front': return v === null || isInt(v, 0, CARD_LIMITS.front) ? null : 'front must be null or a whole number 0..' + CARD_LIMITS.front;
    case 'back': return v === null || isInt(v, 0, CARD_LIMITS.back) ? null : 'back must be null or a whole number 0..' + CARD_LIMITS.back;
    case 'partner': return v === null || isInt(v, 1, CARD_LIMITS.partner) ? null : 'partner must be null or a species id 1..' + CARD_LIMITS.partner;
    case 'trophy': return v === null || (typeof v === 'string' && CARD_TROPHY_RE.test(v)) ? null : 'trophy must be null or a trophy id (a-z, 0-9 and _, 1 to 24 of them)';
    // schema 7
    case 'paint': case 'hair': case 'cardBg': case 'battleBg': return intOrNull(key, v);
    default: return 'unknown card key ' + key;
  }
}

/** Every problem of a stored card (profile.js checkProfile adds them under the code 'profile.card'): [{ path, message }]. `_unknown` is allowed (profile.js checks bags). */
export function cardIssues(card) {
  if (!isObj(card)) return [{ path: 'card', message: 'card must be an object' }];
  const out = [];
  for (const k of CARD_KEYS) {
    if (CARD_OPTIONAL_KEYS.includes(k) && !Object.prototype.hasOwnProperty.call(card, k)) continue;          // (an optional key may be left out)
    if (!Object.prototype.hasOwnProperty.call(card, k)) { out.push({ path: 'card.' + k, message: 'card.' + k + ' is missing' }); continue; }
    const why = cardFieldIssue(k, card[k]);
    if (why) out.push({ path: 'card.' + k, message: why });
  }
  for (const k of Object.keys(card)) if (!CARD_KEYS.includes(k) && k !== '_unknown') out.push({ path: 'card.' + k, message: 'unexpected key ' + k });
  return out;
}

/** Repair: a field that is missing or wrong becomes its empty value (an optional key that is wrong is left out; one that is absent is not a repair). -> { card, repaired: [key...] }.
 *  The `_unknown` bag is NOT handled here (profile.js does bags). */
export function repairCard(input) {
  const src = isObj(input) ? input : {}, card = emptyCard(), repaired = [];
  for (const k of CARD_KEYS) {
    if (CARD_OPTIONAL_KEYS.includes(k) && !Object.prototype.hasOwnProperty.call(src, k)) continue;
    if (Object.prototype.hasOwnProperty.call(src, k) && !cardFieldIssue(k, src[k])) card[k] = src[k];
    else if (Object.prototype.hasOwnProperty.call(src, k) || isObj(input)) repaired.push(k);
  }
  return { card, repaired };
}

/** A patch for a card (what the new-trainer screens and the trainer card save): only CARD_KEYS, each valid. -> { ok: true, patch } | { ok: false, key, message }. */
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

/** The card of a profile as a reader should see it: always the keys of the empty card, and `trophy` when the stored card holds a well-formed one (a profile from an older build, or
 *  none at all, reads as the empty card; a schema 6 card read by this build reads with the schema 7 keys null). Never throws. */
export function cardOf(profile) {
  const c = profile && isObj(profile.card) ? profile.card : null;
  if (!c) return emptyCard();
  return repairCard(c).card;
}

/** Has this profile been through the NEW TRAINER screens? */
export const isMade = (profile) => cardOf(profile).made === true;
