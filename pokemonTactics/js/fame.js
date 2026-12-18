// pokemonTactics/js/fame.js -- THE HALL OF FAME'S RECORDS (RULES.md "The Hall of Fame"): each time the story reaches the Hall of Fame, the party
// that entered it is recorded; the PC's HALL OF FAME (a row at every Pokemon Center, as FireRed's PC has it) shows the records again, one by one.
// The row's name and the record's number are the zone ROM's own (SoulGold: "Hall of Fame", "Hall of Fame No. {n}"; Ultra Violet, FireRed's:
// "HALL OF FAME", "HALL OF FAME No. {n}"); the level is words.js creditsLv, as on the credits' Hall of Fame.
//
//   FAME_MAX                         the records kept (FireRed's HALL_OF_FAME_MAX_TEAMS: 50; the oldest go first)
//   FAME_TEXT[zone]                  { title, no } ROM offsets (the row's name; the record's number)
//   fameLine(rom, at, vals)          -> the ROM line (romFill)
//   fameRecord(run, mons)            -> the run with one more record { mons: [{ species, level, name }] (the party, at most 6) } (pure)
//   fameOk(hof)                      -> a saved run.hof is well formed
//   openFame(run)                    -> ui: the newest record, its first Pokemon
//   famePress(ui, run, action)       -> { ui, close }   LEFT / RIGHT or A: the Pokemon; UP / DOWN or L / R: the record; B: back
//   famePointer(ui, run, hit)        -> the same        hit: one of fameView(...).hits
//   fameView(ui, run, text)          -> what campaign_screen.js draws (text: { no(n), lv })
// Pure ES module: no DOM, no clock, no randomness.
import { romFill } from './mart.js';

export const FAME_MAX = 50;
export const FAME_TEXT = Object.freeze({
  johto: Object.freeze({ title: 0xf42858, no: 0xf44a3e }),
  'kanto-uv': Object.freeze({ title: 0x3ec5aa, no: 0x4160b4 }),
});
export function fameLine(rom, at, vals = []) { return rom && at > 0 ? romFill(rom, at, vals, {}).replace(/\{FA\}/g, ' ').trim() : ''; }

const clone = (v) => JSON.parse(JSON.stringify(v));
export function fameRecord(run, mons) {
  const out = clone(run), list = Array.isArray(out.hof) ? out.hof : [];
  const party = (mons || []).slice(0, 6).filter((m) => m && m.species > 0).map((m) => ({ species: m.species | 0, level: m.level | 0, name: String(m.name || '').slice(0, 12) }));
  if (!party.length) return out;
  list.push({ mons: party });
  out.hof = list.slice(-FAME_MAX);
  return out;
}
export function fameOk(hof) {
  if (hof === undefined) return true;
  return Array.isArray(hof) && hof.length <= FAME_MAX && hof.every((e) => e && Array.isArray(e.mons) && e.mons.length >= 1 && e.mons.length <= 6
    && e.mons.every((m) => m && Number.isInteger(m.species) && m.species > 0 && Number.isInteger(m.level) && m.level >= 1 && m.level <= 100 && typeof m.name === 'string' && m.name.length <= 12));
}

export const FAME_GEOM = Object.freeze({
  head: Object.freeze({ y: 2 }),
  pic: Object.freeze({ x: 88, y: 18 }),
  info: Object.freeze({ x: 40, y: 84, w: 160, h: 32 }),
  icons: Object.freeze({ y: 124, gap: 36 }),
  prev: Object.freeze({ x: 0, y: 18, w: 80, h: 64 }), next: Object.freeze({ x: 160, y: 18, w: 80, h: 64 }),
});

export function openFame(run) { const n = Array.isArray(run.hof) ? run.hof.length : 0; return { rec: Math.max(0, n - 1), i: 0 }; }
export function famePress(ui0, run, action) {
  const ui = { ...ui0 }, list = Array.isArray(run.hof) ? run.hof : [];
  if (action === 'b' || action === 'start' || !list.length) return { ui, close: true };
  const mons = (list[ui.rec] || list[0]).mons;
  if (action === 'right' || action === 'a') ui.i = (ui.i + 1) % mons.length;
  else if (action === 'left') ui.i = (ui.i + mons.length - 1) % mons.length;
  else if (action === 'up' || action === 'l') { ui.rec = (ui.rec + list.length - 1) % list.length; ui.i = 0; }
  else if (action === 'down' || action === 'r') { ui.rec = (ui.rec + 1) % list.length; ui.i = 0; }
  return { ui, close: false };
}
export function famePointer(ui, run, hit) {
  if (!hit) return famePress(ui, run, 'a');                     // a tap anywhere else: the next Pokemon
  if (hit.kind === 'prev') return famePress(ui, run, 'left');
  if (hit.kind === 'next') return famePress(ui, run, 'right');
  if (hit.kind === 'mon') return { ui: { ...ui, i: hit.i }, close: false };
  return { ui, close: false };
}
export function fameView(ui, run, text) {
  const list = Array.isArray(run.hof) ? run.hof : [], e = list[ui.rec];
  if (!e) return null;
  const G = FAME_GEOM, n = e.mons.length, x0 = 120 - (n * G.icons.gap) / 2 + 2, m = e.mons[ui.i] || e.mons[0];
  const hits = [{ kind: 'prev', ...G.prev }, { kind: 'next', ...G.next }, ...e.mons.map((_, i) => ({ kind: 'mon', i, x: x0 + i * G.icons.gap, y: G.icons.y - 8, w: 32, h: 32 }))];
  return { geom: G, head: text.no(ui.rec + 1), mon: { ...m, lv: text.lv + ' ' + m.level }, i: ui.i, n,
    icons: e.mons.map((x, i) => ({ species: x.species, x: x0 + i * G.icons.gap, on: i === ui.i })), rec: ui.rec, recs: list.length, hits };
}
