// pokemonTactics/js/credits.js -- THE END CREDITS (RULES.md "The end credits"): what the Hall of Fame's ROM script starts with its last special
// (SoulGold `special 0x12E; waitstate`, pokeemerald's GameClear: the Hall of Fame screen, then the credits), played in the overworld over a black
// screen: the HALL OF FAME (each Pokemon of the party with its cry, then the whole party), the ROM's own credits pages (the hack's staff and thanks,
// read from the ROM's credits entry table), then THE END. The ROM script goes on (waitstate) when the credits end.
// Pure ES module (browser + Node): no DOM, no clock, no randomness. NOTHING ROM-DERIVED IS WRITTEN HERE: offsets and frame counts only.
//
//   creditsPages(rom, at)       -> [[{ title, addr }]]  the ROM's pages: at = { table, pages, per } (ops.credits); an entry is { u8, bool8 isTitle,
//                                  u16 pad, ptr text } (pokeemerald credits.c struct CreditsEntry), the table PAGES x PER pointers to entries
//   creditsStart(mons)          -> the credits state (story_mode.js c.owCredits): mons = [{ species, level, name }] (the party, at most 6)
//   creditsFrame(st, held, n)   one frame (held.a / held.b: fast); n = the page count -> [events] ({ type: 'cry', species } as a Pokemon comes in)
//   creditsPress(st, action, n) A: the next Pokemon / the end's way out; START: straight to THE END (and out of it)
//   creditsOver(st)             -> true once the credits are done (the ROM script goes on)
//   creditsPhase(st)            -> 'fame' | 'party' | 'roll' | 'end'
//   CREDITS_T                   the frame counts (site choice)
//
// SITE CHOICES (the ROM's own screens are not run, their code is not decoded): the Hall of Fame and THE END are drawn by this site in the ROM's font
// and windows (Gold / Silver / Crystal's order: the party one by one, then the staff roll, then THE END); each credits page fades in and out on black
// while a Pokemon of the party walks across the screen (Gold and Silver's credits show Pokemon between the pages); A holds speed the roll up x4.

const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const fileOf = (rom, p) => (p >= 0x08000000 && p - 0x08000000 < rom.length ? p - 0x08000000 : -1);

/** Site choice: frames. fame: one Pokemon (in: its slide; A goes on after it), party: the whole party, page: one credits page (fade: its fade in and
 *  out), end: THE END before it ends by itself (endA: before A ends it), fast: the roll's speed while A or B is held. */
export const CREDITS_T = Object.freeze({ in: 24, fame: 120, party: 180, page: 210, fade: 24, end: 420, endA: 60, fast: 4 });
export const CREDITS_PARTY = 6;

/** The ROM's credits pages (see the header); [] when the table is not there. Empty entries stay (they are the ROM's blank lines). */
export function creditsPages(rom, at) {
  if (!rom || !at || !(at.table > 0) || !(at.pages > 0) || !(at.per > 0)) return [];
  const pages = [];
  for (let p = 0; p < at.pages; p++) {
    const page = [];
    for (let i = 0; i < at.per; i++) {
      const e = fileOf(rom, u32(rom, at.table + 4 * (p * at.per + i)));
      if (e < 0) return [];
      const t = fileOf(rom, u32(rom, e + 4));
      if (t < 0) return [];
      page.push({ title: rom[e + 1] === 1, addr: rom[t] === 0xff ? 0 : t });
    }
    pages.push(page);
  }
  return pages;
}

export function creditsStart(mons) {
  const party = (Array.isArray(mons) ? mons : []).filter((m) => m && Number.isInteger(m.species) && m.species > 0).slice(0, CREDITS_PARTY)
    .map((m) => ({ species: m.species, level: m.level | 0, name: String(m.name || '') }));
  return { phase: party.length ? 'fame' : 'roll', i: 0, t: 0, page: 0, mons: party, done: false, cried: -1 };
}
export const creditsPhase = (st) => (st ? st.phase : null);
export const creditsOver = (st) => !st || !!st.done;

function next(st, n) {
  if (st.phase === 'fame') { if (st.i + 1 < st.mons.length) { st.i++; st.t = 0; } else { st.phase = 'party'; st.t = 0; } return; }
  if (st.phase === 'party') { st.phase = n > 0 ? 'roll' : 'end'; st.page = 0; st.t = 0; return; }
  if (st.phase === 'roll') { if (st.page + 1 < n) { st.page++; st.t = 0; } else { st.phase = 'end'; st.t = 0; } return; }
  st.done = true;
}

export function creditsFrame(st, held = null, n = 0) {
  const ev = [];
  if (!st || st.done) return ev;
  if (st.phase === 'fame' && st.cried !== st.i) { st.cried = st.i; ev.push({ type: 'cry', species: st.mons[st.i].species }); }
  const fast = st.phase === 'roll' && held && (held.a || held.b) ? CREDITS_T.fast : 1;
  st.t += fast;
  const len = st.phase === 'fame' ? CREDITS_T.fame : st.phase === 'party' ? CREDITS_T.party : st.phase === 'roll' ? CREDITS_T.page : CREDITS_T.end;
  if (st.t >= len) next(st, n);
  return ev;
}

export function creditsPress(st, action, n = 0) {
  if (!st || st.done) return;
  if (action === 'start') { if (st.phase === 'end') { if (st.t >= CREDITS_T.endA) st.done = true; } else { st.phase = 'end'; st.t = 0; } return; }
  if (action !== 'a') return;
  if (st.phase === 'fame' && st.t >= CREDITS_T.in) next(st, n);
  else if (st.phase === 'party' && st.t >= CREDITS_T.in) next(st, n);
  else if (st.phase === 'end' && st.t >= CREDITS_T.endA) st.done = true;
}

/** A credits page's light (0..16, the GBA's BLDY steps: 16 = full) at frame t: it fades in, stands, fades out. */
export function pageLight(t) {
  const T = CREDITS_T, k = Math.min(t, T.page - t);
  return Math.max(0, Math.min(16, Math.round((k / T.fade) * 16)));
}
