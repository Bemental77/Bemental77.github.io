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
//                          plays 899 too (INFERRED: music_map.js has no separate wild-victory song for this ROM)
//   a lost stage           'defeat' (391, the ROM's only sad fanfare: music_map.js marks it a design choice)
//   EXP screen             the level-up fanfare (947) when someone grew, the evolved fanfare (950) when someone evolved, then the victory music
//   Pokemon Center         'pokecenter' (400) after the heal fanfare (946)
//   cries                  a unit that faints (the Arena's 'faint' cry), a Pokemon that joins (a starter chosen, a recruit)
//   menu sounds            the Arena's se_cursor / se_select / se_back (the ROM's SE) on menu moves, confirms and backs; none for moving the map cursor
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
  const overOf = (m) => (m && m.sim && m.sim.over ? m.sim.over : null);
  switch (c.scene) {
    case 'title': case 'zone': case 'starter': return T('title', 'title');
    case 'world': case 'party': case 'member': return c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : T('town');
    case 'center': return T('heal', 'pokecenter');
    case 'deploy': {
      const p = c.pending;
      if (p && p.kind === 'wild') return T(plan.fieldSong[plan.nodeIndex(p.node)] || plan.nodes[plan.nodeIndex(p.node)]);
      if (p && Number.isInteger(p.stage)) return T(plan.stageMap[p.stage]);
      return c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : null;
    }
    case 'battle': {
      const cls = battleClasses(), o = overOf(c.inner);
      if (o) return o.winner === 0 ? T(victoryKey(cls)) : T('defeat');
      return T(battleKey(cls));
    }
    case 'story': case 'recruit': return T(victoryKey(battleClasses()));
    case 'gain': {
      const rows = (c.gain && c.gain.rows) || [], v = victoryKey(battleClasses());
      if (rows.some((r) => r.evolved)) return T('evolved', v);
      if (rows.some((r) => r.up)) return T('levelup', v);
      return T(v);
    }
    case 'lost': return T('defeat');
    case 'quick': {
      const o = overOf(c.inner);
      if (o) return o.winner === 0 ? T(victoryKey(plan.quickClasses)) : T('defeat');
      return T(battleKey(plan.quickClasses));
    }
    default: return null;
  }
}

/** PURE: the cries a step from campaign model a to b asks for: [{ species, mode: 'normal' | 'faint' }]. */
export function criesBetween(a, b) {
  const out = [];
  if (!a || !b) return out;
  const ua = a.inner && a.inner.sim ? a.inner.sim.units : null, ub = b.inner && b.inner.sim ? b.inner.sim.units : null;
  if (ua && ub && a.inner !== b.inner) {
    for (const u of ub) { const p = ua.find((x) => x.id === u.id); if (p && p.alive && !u.alive) out.push({ species: u.species, mode: 'faint' }); }
  }
  const ra = a.run ? a.run.roster.length : 0, rb = b.run ? b.run.roster.length : 0;
  if (b.run && rb > ra) out.push({ species: b.run.roster[rb - 1].species, mode: 'normal' });
  return out;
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
      const m = /^song:(\d+)$/.exec(key); if (m) return st === 'soulgold' ? { index: +m[1], loops: true, jingle: false, label: 'ROM map music ' + m[1], confidence: 'high' } : null; return mm.songFor(st, key);
    },
    resolveSong: (st, key) => {
      const u = /^uvsong:(\d+)\|(.*)$/.exec(key);
      if (u) return st === 'ultraviolet' ? { key, requested: key, index: +u[1], loops: true, jingle: false, label: 'Ultra Violet map music ' + u[1], confidence: 'high' } : wrapped.resolveSong(st, u[2]);
      const m = /^song:(\d+)$/.exec(key); if (m) return st === 'soulgold' ? { key, requested: key, index: +m[1], loops: true, jingle: false, label: 'ROM map music ' + m[1], confidence: 'high' } : mm.resolveSong(st, 'town'); return mm.resolveSong(st, key);
    },
  });
  let wrapped = null;
  const sys = soundMod.createSoundSystem({ page: 'tactics', effects: true, bar: false, input: () => input, storage, enableDomNav, ownNav: true, loadMap: async () => (wrapped = wrapMap(mapMod || await import('../../pokemonarena/js/music_map.js'))), onPanelOpen, onPanelClose });
  const A = { want: null, plan: null, cries: 0, sfx: 0 };
  return {
    sys,
    setRom({ bytes, pack, plan }) { sys.setRom({ bytes, pack }); A.plan = plan; },
    /** every frame: ask for the scene's song when it changes (a jingle's 'then' follows by itself) */
    update(c) {
      if (!A.plan) return;
      const s = songFor(c, A.plan), sig = s ? s.key + '>' + (s.then || '') : '';
      if (sig === A.want) return;
      A.want = sig;
      if (s) sys.director.set(s.key, s.then || undefined); else sys.director.stop();
    },
    /** after a step of the model: cries + the menu sound */
    step(before, after, action, inMenu) {
      const z = after && after.run && A.plan && A.plan.zones ? A.plan.zones[after.run.region] : null;      // a zone on the second ROM: its SoulGold twin's cry
      for (const cr of criesBetween(before, after)) { const sp = z && z.cry ? z.cry(cr.species) : cr.species; if (!sp) continue; try { sys.playCry(sp, cr.mode); A.cries++; } catch (_e) { /* a cry must never break the game */ } }
      if (action) { const se = menuSound(action, JSON.stringify(before) !== JSON.stringify(after), inMenu); if (se) { sys.sfx(se); A.sfx++; } }
    },
    openPanel: (done) => sys.openPanel(done),
    state: () => ({ want: A.want, cries: A.cries, sfx: A.sfx, sys: sys.state() }),
  };
}
