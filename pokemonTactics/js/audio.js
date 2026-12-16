// pokemonTactics/js/audio.js -- WHAT THE GAME PLAYS, FROM THE ROM: the music for every scene, the cries, the menu sounds. The sound itself is the
// Pokemon Arena's sound system (pokemonarena/js/sound_system.js: the mixer, the MP2K music engine on the ROM's own song table, the cries, the SOUND
// panel, the O mute key, the "tap for sound" prompt), mounted UNCHANGED; this file only decides WHICH song.
//
//   const plan = buildSongPlan({ rom, G, manifest })   // G = campaign_game.js buildCampaignGame(...), manifest = stage.manifest.json (the quick battle)
//   songFor(c, plan) -> { key, then } | null      // PURE: the campaign model -> the music key (music_map.js key, or 'song:N' = ROM song-table index N)
//   createTacticsAudio({ soundMod, input })      // the page side (boot.js): the Arena's sound system + update(c) / press(before, after, action)
//
// The songs (every index is the ROM's; the rules are the ROM's own code where it has one, pokemonarena/js/music_map.js has the addresses):
//   title / starter        'title'  (MUS-TITLE, 413; it does not loop in the ROM, so it is asked again when it ends)
//   world map, party       the map music of the node you stand on: the u16 at +16 of the ROM map header (pokeemerald MapHeader.music) of the node's first map
//   deploy (preparations)  the map music of the stage's battle map
//   a battle               the ROM's GetBattleBGM rule by trainer class (@0x081EFBEC): no trainer (wild) -> 887; class 38 Champion -> 895; 31 / 32
//                          Elite Four / Leader -> 889; 50 rival -> 890; 68 / 80 Team Rocket -> 891; any other class -> 888. A stage with several
//                          trainers plays the highest of those (champion > leader > rival > rocket > trainer): site choice, the ROM has one trainer a battle.
//   the win                the ROM's victory handler rule (@0x0808B810): class 32 Leader -> 354 (MUS-VICTORY-GYM-LEADER), any other -> 899; a wild win
//                          plays 899 too (INFERRED: music_map.js has no separate wild-victory song for this ROM). It starts when the RESULT is on
//                          screen (model.js's queued 'over' step), never when the last command is entered: the attack, drain and faint come first
//   a lost stage           'defeat' (391, the ROM's only sad fanfare: music_map.js marks it a design choice), then 'result_lose' (the Arena's RESULT_PLAN)
//   BAG / TRAINER / items  keep the song of the screen they open from (the world map's, the title's, the victory music)
//   EXP screen             the level-up fanfare (947) when someone grew, then the victory music (no one evolves here: [tr3-f:F89])
//   PROMOTION              the evolution song while the forms flash, the evolved fanfare (950) when the evolution completes
//                          (both, and the heal fanfare, play to their END whatever screen comes next -- then that screen's song)
//   Pokemon Center         'pokecenter' (400) after the heal fanfare (946)
//   cries                  a unit that faints, on the first frame of its faint ANIMATION (the Arena's 'faint' cry + SE se_faint, as the Arena's onFaint),
//                          a Pokemon that joins (a starter chosen, a recruit; not a roster read back by CONTINUE), and the story's ROM scripts'
//                          playmoncry (the overworld's 'owAudio' effect: the starter popping out of its ball in Elm's lab)
//   hit sounds             the Arena's se_hit_normal / super / weak (the battle script's SE 13 / 14 / 12) at the start of a hit's HP drain
//   VERSUS                 the lobby keeps the title song; a match plays 'battle_normal' (site choice: no trainer class), then this player's result
//   menu sounds            the Arena's se_cursor / se_select / se_back (the ROM's SE) on menu moves, confirms and backs; none for moving the map cursor,
//                          none for a press while the battle is playing out (boot.js: mode 'busy' before the press -- skipping a message is no choice)
//
// A ZONE ON THE SECOND ROM (Kanto from Pokemon Ultra Violet): its world map, deploy and field songs are ITS map headers' music (FireRed's MapHeader
// music u16 at +16, world_frlg.js), keyed 'uvsong:N|<fallback>': the Arena's sound system plays a song of the soundtrack in use, so song N of Ultra
// Violet plays when the player's soundtrack is Ultra Violet (the SOUND panel); with the SoulGold soundtrack the fallback plays, the SoulGold song of
// the same place (the hidden SoulGold Kanto zone's node of the same id: its HGSS Kanto map music), else 'town'. Its battles use FireRed's trainer
// classes mapped onto the rule above (UV_CLASS: Leader 84 -> 32, Elite Four 87 -> 31, Champion 90 -> 38, rival 81 / 89 -> 50, Team Rocket 85 -> 68;
// the Arena's music map then gives each soundtrack its own song for that key, music_map.js). Its cries are the SoulGold species of the same Pokemon
// (rom_frlg.js sgSpecies; none for a Pokemon SoulGold does not have).
// NOTHING ROM-DERIVED IS WRITTEN HERE: rules and code addresses only. songFor / buildSongPlan are pure (no DOM, no clock, no storage).

import { WORLD_OFFSETS } from '../../pokemonarena/js/world_rom.js';
import { readTrainer } from './trainers_rom.js';

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const ptrOf = (b, o) => { const p = u32(b, o); return p >= 0x08000000 && p - 0x08000000 < b.length ? p - 0x08000000 : -1; };

/** The ROM map header's music (u16 at +16) of map group.num, or 0. */
export function mapMusic(rom, group, num) {
  const arr = ptrOf(rom, WORLD_OFFSETS.mapGroups + 4 * group);
  const h = arr < 0 ? -1 : ptrOf(rom, arr + 4 * num);
  return h < 0 ? 0 : u16(rom, h + 16);
}

/** GetBattleBGM's trainer-class rule (music_map.js keys), several trainers -> the highest. classIds empty = a wild battle. */
export function battleKey(classIds) {
  if (!classIds || !classIds.length) return 'battle_easy';
  if (classIds.includes(38)) return 'battle_final';
  if (classIds.includes(31) || classIds.includes(32)) return 'battle_hard';
  if (classIds.includes(50)) return 'battle_rival';
  if (classIds.includes(68) || classIds.includes(80)) return 'battle_villain';
  return 'battle_normal';
}
/** The victory handler's rule: a Leader -> 'victory_gym', anyone else (and a wild win) -> 'victory'. */
export const victoryKey = (classIds) => (classIds && classIds.includes(32) ? 'victory_gym' : 'victory');
const songKey = (n) => (n > 0 ? 'song:' + n : 'town');
/** The fanfares the ROM's script waits on (sFanfares @0x08F3C594 lists each with its length): once started they play to the end, whatever screen comes next. */
export const FANFARES = new Set(['levelup', 'evolved', 'heal']);
/** FireRed trainer classes (Ultra Violet's) -> the SoulGold class of the same role, for battleKey / victoryKey (site mapping; RULES.md "Zones"). */
export const UV_CLASS = Object.freeze({ 81: 50, 84: 32, 85: 68, 87: 31, 89: 50, 90: 38 });
const uvKey = (n, fallback) => (n > 0 ? 'uvsong:' + n + '|' + (fallback || 'town') : fallback || 'town');

/** Everything songFor needs, read once from the ROM. */
export function buildSongPlan({ rom, G, manifest = null }) {
  const pack = G.kit.pack;
  // (zones) one plan per zone: each zone's nodes play their own ROM map music (Kanto's Pallet / Pewter / Route 1 ... songs are its maps' header music)
  const zonePlan = (story, region, Z = null, fb = null) => {
    // a zone on the second ROM: its own map music (Z.world, the zone's world), each with the SoulGold fallback of the node of the same id (fb)
    const uv = !!(Z && Z.rom === 'uv');
    const music = (g, n) => (uv ? Z.world.map(g, n).music : mapMusic(rom, g, n));
    const fbOf = (id) => { if (!fb) return null; const k = fb.ids.indexOf(id); return k < 0 ? null : fb.nodes[k]; };
    const key = (g, n, nodeId) => (uv ? uvKey(music(g, n), fbOf(nodeId)) : songKey(music(g, n)));
    const nodes = region.nodes.map((n) => key(n.maps[0][0], n.maps[0][1], n.id));
    const fieldSong = region.nodes.map((n) => (n.field ? key(n.field.map.group, n.field.map.num, n.id) : null));
    const stageNode = (i) => { const nd = region.nodes.find((n) => n.stages.includes(i)); return nd ? nd.id : null; };
    const stageMap = story.stages.map((s, i) => key(s.entry.map.group, s.entry.map.num, stageNode(i)));
    const classMemo = new Map();
    const stageClasses = (i, starter) => {
      const k = i + ':' + starter;
      if (!classMemo.has(k)) classMemo.set(k, story.stages[i].trainers(starter).map((t) => (t.trainer ? t.trainer.classId : t.classId)).filter((x) => Number.isInteger(x)).map((x) => (uv ? UV_CLASS[x] || 0 : x)));
      return classMemo.get(k);
    };
    const cry = uv ? (sp) => (Z.pack.species[sp] && Z.pack.species[sp].sgSpecies) || 0 : null;
    return { nodes, fieldSong, stageMap, stageClasses, cry, ids: region.nodes.map((n) => n.id), nodeIndex: (id) => (Number.isInteger(id) && id >= 0 && id < region.nodes.length ? id : Math.max(0, region.nodes.findIndex((n) => n.id === id))) };   // a node id, or (pending.node) its index
  };
  let quickClasses = [];
  try { const qm = manifest; const tid = qm && qm.stages ? qm.stages[0].trainer : null; const t = Number.isInteger(tid) ? readTrainer(rom, pack, tid) : null; if (t) quickClasses = [t.classId]; } catch (_e) { quickClasses = []; }
  const zones = {};
  if (G.regions) for (const id of Object.keys(G.regions)) if (G.regions[id].rom !== 'uv') zones[id] = zonePlan(G.regions[id].story, G.regions[id].region);
  const fb = zones.kanto || null;           // the SoulGold songs of Kanto's places (the hidden stand-in zone): the second ROM's zone's fallback
  if (G.regions) for (const id of Object.keys(G.regions)) if (G.regions[id].rom === 'uv') zones[id] = zonePlan(G.regions[id].story, G.regions[id].region, G.regions[id], fb);
  return { ...zonePlan(G.story, G.region), quickClasses, zones };
}

const T = (key, then = null) => ({ key, then });

/** PURE: what should be playing for campaign model c. */
export function songFor(c, plan0) {
  if (!c) return null;
  const plan = c.run && plan0.zones && plan0.zones[c.run.region] ? { ...plan0, ...plan0.zones[c.run.region] } : plan0;
  const battleClasses = () => (c.battle && c.battle.kind !== 'wild' && Number.isInteger(c.battle.stage) && c.run ? plan.stageClasses(c.battle.stage, c.run.starter) : []);
  // the PRESENTED end (model.js's queued 'over' step: m.scene 'result', m.result.winner), NOT sim.over -- that is set the moment the last command is
  // applied, before its attack, HP drain, faint and "fainted!" line are shown, and the victory music must not run ahead of the picture
  const overOf = (m) => (m && m.scene === 'result' && m.result ? m.result : null);
  switch (c.scene) {
    case 'title': case 'zone': case 'fmode' /* [trackA:fainting] */: case 'starter': return T('title', 'title');
    case 'world': case 'party': case 'member': case 'bag': case 'pc' /* [catch] */: return c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : T('town');
    case 'profile': return c.prof && c.prof.from === 'world' && c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : T('title', 'title');
    case 'ow': case 'card': case 'chron': {                       // (story) the ROM map's own song: Ultra Violet's (uvKey), or SoulGold's own (songKey)
      if (!(c.ow && c.ow.music > 0)) return T('town');
      const z = c.run ? c.run.region : c.zone;
      return z === 'johto' ? T(songKey(c.ow.music)) : (!c.run || c.run.region === 'kanto-uv' || c.zone === 'kanto-uv') ? T(uvKey(c.ow.music, 'town')) : T('town');
    }
    case 'center': return T('heal', 'pokecenter');
    case 'prepmap':                                            // [track-b:prep] PREPARATIONS' map: the deploy screen's song
    case 'deploy': {
      const p = c.pending;
      if (p && p.kind === 'wild') return T(plan.fieldSong[plan.nodeIndex(p.node)] || plan.nodes[plan.nodeIndex(p.node)]);
      if (p && Number.isInteger(p.stage)) return T(plan.stageMap[p.stage]);
      return c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : null;
    }
    case 'battle': {
      const cls = battleClasses(), o = overOf(c.inner);
      if (o) return o.winner === 0 ? T(victoryKey(cls)) : T('defeat', 'result_lose');
      return T(battleKey(cls));
    }
    case 'story': case 'recruit': case 'loot': case 'caught' /* [catch] */: return T(victoryKey(battleClasses()));
    case 'gain': {
      const rows = (c.gain && c.gain.rows) || [], v = victoryKey(battleClasses());
      // [tr3-f:F89] the EXP screen only levels: the level-up fanfare (the evolved fanfare belongs to the PROMOTION screen below, when one is taken)
      if (rows.some((r) => r.up || r.levelled)) return T('levelup', v);
      return T(v);
    }
    // [track-b] begin -- the rank-ups: the victory music goes on; PROMOTION: the ROM's evolution song while the forms flash, its 'evolved' fanfare when
    // the evolution completes (then the victory music); a cancelled one: the evolution song stops for the victory music
    case 'bond': return T(victoryKey(battleClasses()));
    case 'promote': {
      const P = c.promo, v = c.battle ? victoryKey(battleClasses()) : (c.run ? plan.nodes[plan.nodeIndex(c.run.at)] : 'town');
      if (P && P.phase === 'anim') return T('evolution');
      if (P && P.phase === 'done') return T('evolved', v);
      return T(v);
    }
    // [track-b] end
    case 'lost': return T('defeat', 'result_lose');
    case 'quick': {
      const o = overOf(c.inner);
      if (o) return o.winner === 0 ? T(victoryKey(plan.quickClasses)) : T('defeat', 'result_lose');
      return T(battleKey(plan.quickClasses));
    }
    default: return null;
  }
}

/** PURE: the cries a step from campaign model a to b asks for: [{ species, mode: 'normal' | 'faint' }].
 *  A faint cry sounds when the FAINT ANIMATION starts (model.js's queued 'faint' step becomes the current step), not when the command that caused it is
 *  applied (that is seconds earlier: the attack, the HP drain and its lines come first). A faint step lasts TIMING.faint ticks and A never skips it
 *  (model.js skipAnim), so its first tick is always seen. A 'normal' cry: a Pokemon JOINS (the starter chosen, a recruit) -- not a roster read from a
 *  save (CONTINUE). a / b may also be bare stage models (VERSUS): { inner }. */
export function criesBetween(a, b) {
  const out = [];
  if (!a || !b) return out;
  const fs = faintStart(a.inner, b.inner);
  if (fs) out.push({ species: fs.species, mode: 'faint' });
  const ra = a.run ? a.run.roster.length : 0, rb = b.run ? b.run.roster.length : 0;
  if (b.run && rb > ra && (a.scene === 'starter' || a.scene === 'recruit')) out.push({ species: b.run.roster[rb - 1].species, mode: 'normal' });
  // [track-b:promote] the evolution scene: the old form's cry as it begins (the ROM's), the new form's when it completes
  const pa = a.scene === 'promote' && a.promo ? a.promo : null, pb = b.scene === 'promote' && b.promo ? b.promo : null;
  if (pb && pb.phase === 'anim' && pb.t <= 1 && !(pa && pa.phase === 'anim' && pa.q[0] && pb.q[0] && pa.q[0].ri === pb.q[0].ri)) out.push({ species: b.run.roster[pb.q[0].ri].species, mode: 'normal' });
  if (pb && pb.phase === 'done' && !(pa && pa.phase === 'done')) out.push({ species: b.run.roster[pb.q[0].ri].species, mode: 'normal' });
  // [catch] each catch's cry as the CAUGHT screen comes to it (it joins)
  const ua = a.scene === 'caught' && a.caughtUi ? a.caughtUi.i : -1, ub = b.scene === 'caught' && b.caughtUi ? b.caughtUi.i : -1;
  if (ub >= 0 && ub !== ua && b.caughtUi.list[ub]) out.push({ species: b.caughtUi.list[ub].species, mode: 'normal' });
  return out;
}
/** The unit whose faint animation starts between stage models ma and mb, or null. */
export function faintStart(ma, mb) {
  const ca = ma && ma.cur, cb = mb && mb.cur;
  if (!cb || cb.k !== 'faint' || !mb.sim || (ca && ca.k === 'faint' && ca.unit === cb.unit)) return null;
  return mb.sim.units.find((x) => x.id === cb.unit) || null;
}
/** PURE: the battle script's effectiveness sound (the Arena's: SE 13 / 14 / 12 = se_hit_normal / super / weak, sound_system.js HIT_KEY) at the START of
 *  a hit's HP drain (model.js's queued 'drain' step, which carries the move's effectiveness `eff`), or null. An item's or Leftovers' drain has no eff. */
export function hitSoundBetween(ma, mb) {
  const ca = ma && ma.cur, cb = mb && mb.cur;
  if (!cb || cb.k !== 'drain' || !Number.isInteger(cb.eff) || cb.eff === 0 || !(cb.to < cb.from)) return null;
  if (ca && ca.k === 'drain' && ca.unit === cb.unit && ca.from === cb.from && ca.to === cb.to) return null;
  return cb.eff > 0x1000 ? 'se_hit_super' : cb.eff < 0x1000 ? 'se_hit_weak' : 'se_hit_normal';
}
// [catch] begin
/** PURE: a throw's sounds (model.js's 'ball' step names its sound on the tick it belongs to: se_ball_throw as it leaves the hand, se_ball_bounce as it
 *  lands, se_ball_wobble at each wobble, se_ball_click when it stays shut, se_ball_open when the Pokemon breaks free) and se_flee as a wild Pokemon's
 *  flight starts; or null. [catch-fix] se_ball_wobble / se_ball_click are not Arena keys: the page plays them by the ROM's song-table index (ROM_SE). */
export function catchSoundBetween(ma, mb) {
  const ba = ma && ma.ball, bb = mb && mb.ball;
  if (bb && bb.sfx && !(ba && ba.sfx === bb.sfx && ba.x === bb.x && ba.y === bb.y && ba.frame === bb.frame)) return bb.sfx;
  const ca = ma && ma.cur, cb = mb && mb.cur;
  if (cb && cb.k === 'flee' && !(ca && ca.k === 'flee' && ca.unit === cb.unit)) return 'se_flee';
  return null;
}
/** [catch-fix] The ROM's own catch sounds, by SoulGold song-table index (the ROM's SE / MUS name table at 0x4CC990 / 0x4CCDC4 names them: 23 SE_BALL,
 *  254 SE_RG_BALL_CLICK, 531 MUS_RG_CAUGHT_INTRO). With another soundtrack in use the wobble falls back to the Arena's se_ball_bounce, and the click
 *  and fanfare are silent (that soundtrack's numbering is not decoded). */
export const ROM_SE = Object.freeze({ se_ball_wobble: 23, se_ball_click: 254 });
export const CAUGHT_FANFARE = 531;
export const isFanfareKey = (k) => FANFARES.has(k) || /^jingle:\d+$/.test(String(k));
// [catch] end
/** PURE: what VERSUS plays (its lobby keeps the title song; a match plays the trainer battle song, then the result for THIS player). vstate = versus.js
 *  state(), vview = its view(). The battle song is a site choice: a link battle has no trainer class, so the ROM rule's "any other class" song. */
export function versusSongFor(vstate, vview) {
  if (!vstate) return null;
  if (vstate.scene !== 'battle' || !vview || !vview.inner) return T('title', 'title');
  const me = vstate.role === 'host' ? 0 : 1;
  const r = vview.inner.result, ended = vstate.ended;
  const won = r ? r.winner === me : ended ? ended.winner === me : null;
  if (won === true) return T('victory');
  if (won === false) return T('defeat', 'result_lose');
  return T('battle_normal');
}

/** The menu sound for one press: which ROM SE the Arena's menus play for it, or null. inMenu: a menu is on screen (not the map cursor). */
export function menuSound(action, changed, inMenu) {
  if (!changed) return null;
  if (action === 'b') return 'se_back';
  if (action === 'a' || action === 'start') return 'se_select';
  if (inMenu && (action === 'up' || action === 'down' || action === 'left' || action === 'right')) return 'se_cursor';
  return null;
}

/** The settings live under tactics.* (the Arena keeps its own under arena.*): the mixer and the menu music read this storage. */
export function tacticsStorage(ls) {
  const k = (key) => String(key).replace(/^arena\./, 'tactics.');
  return {
    getItem: (key) => { try { return ls ? ls.getItem(k(key)) : null; } catch (_e) { return null; } },
    setItem: (key, v) => { try { if (ls) ls.setItem(k(key), v); } catch (_e) { /* storage refused */ } },
    removeItem: (key) => { try { if (ls) ls.removeItem(k(key)); } catch (_e) { /* storage refused */ } },
  };
}

/**
 * The page side: the Arena's sound system for this page, and the per-frame hooks. soundMod = the sound_system.js module namespace, mapMod = music_map.js.
 * 'song:N' keys are answered by a wrapped music map (createSoundSystem's own loadMap option; nothing in the Arena is changed).
 */
export function createTacticsAudio({ soundMod, mapMod, input, storage, enableDomNav, onPanelOpen, onPanelClose }) {
  const wrapMap = (mm) => ({
    ...mm,
    songFor: (st, key) => {
      const u = /^uvsong:(\d+)\|(.*)$/.exec(key);
      if (u) return st === 'ultraviolet' ? { index: +u[1], loops: true, jingle: false, label: 'Ultra Violet map music ' + u[1], confidence: 'high' } : wrapped.songFor(st, u[2]);
      const m = /^song:(\d+)$/.exec(key); if (m) return st === 'soulgold' ? { index: +m[1], loops: true, jingle: false, label: 'ROM map music ' + m[1], confidence: 'high' } : null;
      const j = /^jingle:(\d+)$/.exec(key); if (j) return st === 'soulgold' ? { index: +j[1], loops: false, jingle: true, label: 'ROM fanfare ' + j[1], confidence: 'high' } : null;   // [catch-fix]
      return mm.songFor(st, key);
    },
    resolveSong: (st, key) => {
      const u = /^uvsong:(\d+)\|(.*)$/.exec(key);
      if (u) return st === 'ultraviolet' ? { key, requested: key, index: +u[1], loops: true, jingle: false, label: 'Ultra Violet map music ' + u[1], confidence: 'high' } : wrapped.resolveSong(st, u[2]);
      const m = /^song:(\d+)$/.exec(key); if (m) return st === 'soulgold' ? { key, requested: key, index: +m[1], loops: true, jingle: false, label: 'ROM map music ' + m[1], confidence: 'high' } : mm.resolveSong(st, 'town');
      const j = /^jingle:(\d+)$/.exec(key); if (j) return st === 'soulgold' ? { key, requested: key, index: +j[1], loops: false, jingle: true, label: 'ROM fanfare ' + j[1], confidence: 'high' } : mm.resolveSong(st, 'victory');   // [catch-fix]
      return mm.resolveSong(st, key);
    },
  });
  let wrapped = null;
  const sys = soundMod.createSoundSystem({ page: 'tactics', effects: true, bar: false, input: () => input, storage, enableDomNav, ownNav: true, loadMap: async () => (wrapped = wrapMap(mapMod || await import('../../pokemonarena/js/music_map.js'))), onPanelOpen, onPanelClose });
  const A = { want: null, plan: null, cries: 0, sfx: 0, log: [] };
  const note = (rec) => { A.log.push(rec); if (A.log.length > 300) A.log.shift(); };
  function want(s) {
    const d = sys.director.state();
    // a song that asks to follow itself (the title does not loop in the ROM: 'title' > 'title') is asked again each time it ends -- the director drops
    // the 'then' when it hands over, and without this the title went silent after its second play
    if (s && s.then === s.key && d.want && d.want.key === s.key && !d.want.then) sys.director.set(s.key, s.then);
    const sig = s ? s.key + '>' + (s.then || '') : '';
    if (sig === A.want) return;
    // a fanfare (level up / evolved) whose 'then' IS the song now asked for: let it finish (the next screen asking for the victory music must not cut it)
    if (s && !s.then && d.want && d.want.then === s.key && d.cur && d.cur.jingle) { A.want = sig; note({ op: 'keep', key: s.key, jingle: d.cur.key }); return; }
    // ...and a fanfare the ROM waits on (level up / evolved / heal: sFanfares carries each one's length, and the game holds its script until it is over)
    // is never cut by ANY next screen: the EXP screen of a stage with no recruit goes straight to the world map, and its level-up fanfare was cut ~1 s in.
    // The fanfare plays to its end, then hands over to the new screen's song (the director: same index playing = no restart; 'then' starts on onEnded).
    // (a next song with a 'then' of its own other than itself -- only the defeat fanfare has one, and no screen leads there from a fanfare -- is not deferred)
    if (s && (!s.then || s.then === s.key) && d.want && isFanfareKey(d.want.key) && s.key !== d.want.key && d.cur && d.cur.jingle && d.cur.key === d.want.key) {
      A.want = sig;
      note({ op: 'keep', key: s.key, then: s.then || null, jingle: d.cur.key });
      sys.director.set(d.want.key, s.key);
      return;
    }
    A.want = sig;
    note({ op: 'want', key: s ? s.key : null, then: s ? s.then : null });
    if (s) sys.director.set(s.key, s.then || undefined); else sys.director.stop();
  }
  const sfx = (key) => { sys.sfx(key); A.sfx++; note({ op: 'sfx', key }); };
  // [catch-fix] a catch sound: the ROM's own by its song-table index on the SoulGold soundtrack; the caught click also starts the ROM's caught fanfare,
  // which then hands back to the song that was playing (the fanfare is kept to its end by want()'s fanfare rule)
  const soundtrack = () => { try { return sys.mixer.soundtrack(); } catch (_e) { return null; } };
  function catchSfx(key) {
    if (!(key in ROM_SE)) { sfx(key); return; }
    if (soundtrack() !== 'soulgold') { if (key === 'se_ball_wobble') sfx('se_ball_bounce'); else note({ op: 'sfx', key, played: false, why: 'soundtrack' }); return; }
    try { sys.director.playEffectIndex(ROM_SE[key], 0); } catch (_e) { /* a sound must never break the game */ }
    A.sfx++; note({ op: 'sfx', key, index: ROM_SE[key] });
    if (key === 'se_ball_click') {
      const d = sys.director.state(), back = d.want && !isFanfareKey(d.want.key) ? d.want.key : null;
      try { sys.director.set('jingle:' + CAUGHT_FANFARE, back || undefined); } catch (_e) { /* ignore */ }
      note({ op: 'jingle', key: 'jingle:' + CAUGHT_FANFARE, then: back });
    }
  }
  const cry = (species, mode) => { try { sys.playCry(species, mode); A.cries++; note({ op: 'cry', species, mode }); } catch (_e) { /* a cry must never break the game */ } };
  return {
    sys,
    setRom({ bytes, pack, plan }) { sys.setRom({ bytes, pack }); A.plan = plan; },
    /** every frame: ask for the scene's song when it changes (a jingle's 'then' follows by itself) */
    update(c) {
      if (!A.plan) return;
      want(songFor(c, A.plan));
    },
    /** every frame while VERSUS owns the picture */
    updateVersus(vstate, vview) { if (A.plan) want(versusSongFor(vstate, vview)); },
    /** after a step of the model: cries + the menu sound */
    step(before, after, action, inMenu, effects = null) {
      // the overworld's ROM script asked for a cry (playmoncry: the species in that ROM's numbering; a zone on the second ROM: its SoulGold twin's)
      for (const e of effects || []) if (e.type === 'owAudio' && e.kind === 'cry' && e.id > 0) { const zz = A.plan && A.plan.zones ? A.plan.zones[e.region] : null; const sp = zz && zz.cry ? zz.cry(e.id) : e.id; if (sp) cry(sp, 'normal'); }
      const h = hitSoundBetween(before && before.inner, after && after.inner);
      if (h) sfx(h);
      const cs = catchSoundBetween(before && before.inner, after && after.inner); if (cs) catchSfx(cs);   // [catch] [catch-fix] the ROM's own wobble / click / fanfare
      const z = after && after.run && A.plan && A.plan.zones ? A.plan.zones[after.run.region] : null;      // a zone on the second ROM: its SoulGold twin's cry
      for (const cr of criesBetween(before, after)) { const sp = z && z.cry ? z.cry(cr.species) : cr.species; if (!sp) continue; cry(sp, cr.mode); if (cr.mode === 'faint') sfx('se_faint'); }     // the Arena's faint: the cry and SE se_faint
      if (action) { const se = menuSound(action, JSON.stringify(before) !== JSON.stringify(after), inMenu); if (se) sfx(se); }
    },
    /** VERSUS: after a press / tick of the match or the lobby (b / a = boot.js snapshots: { inner, sig }) -- hit sounds, faint cries, menu sounds */
    stepVersus(b, a, action, inMenu) {
      const h = hitSoundBetween(b && b.inner, a && a.inner);
      if (h) sfx(h);
      const f = faintStart(b && b.inner, a && a.inner);
      if (f) { cry(f.species, 'faint'); sfx('se_faint'); }
      if (action) { const se = menuSound(action, !!(b && a && b.sig !== a.sig), inMenu); if (se) sfx(se); }
    },
    openPanel: (done) => sys.openPanel(done),
    state: () => ({ want: A.want, cries: A.cries, sfx: A.sfx, log: A.log.slice(), sys: sys.state() }),
  };
}
