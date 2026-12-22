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
//   deploy (preparations)  the battle's own song (below): the ROM starts it with the battle transition, so it plays from the first frame of
//                          PREPARATIONS (its MAP and ITEMS too) and BEGIN goes on with it, no restart (ob-music; it was the battle map's music)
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
//   POKe MART              the mart's own ROM map music (mart.js MART_ROM room: its header's u16 at +16), on every sub-screen with no restart
//   cries                  a unit that faints, on the first frame of its faint ANIMATION (the Arena's 'faint' cry + SE se_faint, as the Arena's onFaint),
//                          a Pokemon that joins (a starter chosen, a recruit; not a roster read back by CONTINUE), and the story's ROM scripts'
//                          playmoncry (the overworld's 'owAudio' effect: the starter popping out of its ball in Elm's lab)
//   hit sounds             the Arena's se_hit_normal / super / weak (the battle script's SE 13 / 14 / 12) at the start of a hit's HP drain
//   VERSUS                 the lobby keeps the title song; a match plays 'battle_normal' (site choice: no trainer class), then this player's result
//   menu sounds            the Arena's se_cursor / se_select / se_back (the ROM's SE) on menu moves, confirms and backs; none for moving the map cursor,
//                          none for a press while the battle is playing out (boot.js: mode 'busy' before the press -- skipping a message is no choice)
//   the story's overworld  NOT a menu (owSound): silent walking, turning, A at nothing and B; the ROM's own field sounds only (START menu, a message's
//                          next page, a YES / NO), and the ROM scripts' playse by song index ([martmusic]: each step used to ring SE-SELECT)
//
// A ZONE ON THE SECOND ROM (Kanto from Pokemon Ultra Violet): its world map, deploy and field songs are ITS map headers' music (FireRed's MapHeader
// music u16 at +16, world_frlg.js), keyed 'uvsong:N|<fallback>': the Arena's sound system plays a song of the soundtrack in use, so song N of Ultra
// Violet plays when the player's soundtrack is Ultra Violet (the SOUND panel); with the SoulGold soundtrack the fallback plays, the SoulGold song of
// the same place (the hidden SoulGold Kanto zone's node of the same id: its HGSS Kanto map music), else 'town'. Its battles use FireRed's trainer
// classes mapped onto the rule above (UV_CLASS: Leader 84 -> 32, Elite Four 87 -> 31, Champion 90 -> 38, rival 81 / 89 -> 50, Team Rocket 85 -> 68;
// the Arena's music map then gives each soundtrack its own song for that key, music_map.js). Its cries are the SoulGold species of the same Pokemon
// (rom_frlg.js sgSpecies; none for a Pokemon SoulGold does not have).
//
// THE BATTLE PRESENTATION'S SOUNDS (tfix-4). Every sound below is found BY ITS NAME in the ROM's own song-name tables (romSongNames: the SoulGold
// build keeps the debug sound-test names: 269 SE names from song 1 at 0x4CC990, 210 music names from song 349 at 0x4CCDC4), so no song number is
// written here; a name the ROM does not have is silent. They are SoulGold songs: keyed 'sgse:N|<fallback key>' / 'sgsong:N|<fallback key>', they play
// with the SoulGold soundtrack, and the Ultra Violet soundtrack plays the fallback (or nothing).
//   the trainers' talk     the battle song (ob-music: it started with PREPARATIONS; the ROM never goes from the battle song back to the trainer's
//                          ENCOUNTER music, which the story's own scripts play on the overworld before the hand-off). encounterSong / stageEnc
//                          (trainer row +29: low 7 bits = the encounter-music id, bit 7 = female; the id indexes the u16 song table at 0x447620)
//                          still read it; stageBattleSong plays it for an intro only when it is handed one.
//   the enemy phase        the FireRed/LeafGreen arrangement of the same battle song (MUS-RG-VS-WILD / -TRAINER / -GYM-LEADER / -CHAMPION; a
//                          villain -> MUS-VS-AQUA-MAGMA, the rival -> MUS-VS-RIVAL), from the enemy banner until the next player banner: FE's phase music
//   the last foe           a trainer stage that started with 2+ foes and has one left: the leader's battle song ('battle_hard'; FE's boss music)
//   the phase banner       SE-MUGSHOT, as the banner sweeps in
//   the send-out           a trainer's / your Pokemon: se_ball_open and its cry as it appears; a wild Pokemon: its cry
//   a step on the map      SE-BRIDGE-WALK each cell, SE-LEDGE over a ledge
//   the map cursor         se_cursor each cell, only when CLICK is turned ON (the map menu's OPTIONS; default OFF)
//   a miss                 se_flee (the ROM's dodge whoosh) on the contact frame
//   a stat change          SE-M-STAT-INCREASE / SE-M-STAT-DECREASE before its line
//   an item used           se_use_item
//   low HP                 se_lowhp once when one of your units' HP drain ends in the red (sound_system.js isLowHp), stopped when the exchange ends
//   the stage's end        the victory music (or the defeat fanfare) starts on the VICTORY banner (model.js 'clear'), not on the EXP screen
//   a recruit              se_ball_throw, then MUS-CAUGHT as a fanfare (played to its end); the spoils screen: the item fanfare ('item')
//   a save                 se_save
//   cries                  a STATUS card (the battle's), a member card, the recruit card (the option under the cursor), the starter at YES / NO
// NOTHING ROM-DERIVED IS WRITTEN HERE: rules, names and code addresses only. songFor / buildSongPlan are pure (no DOM, no clock, no storage).

import { WORLD_OFFSETS } from '../../pokemonarena/js/world_rom.js';
import { decodeText } from '../../pokemonarena/js/charset.js';
import { TRAINER_TABLE } from '../../pokemonarena/js/trainer_figures.js';
import { readTrainer } from './trainers_rom.js';
import { word } from './words.js';
import { MART_ROM } from './mart.js';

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
export const FANFARES = new Set(['levelup', 'evolved', 'heal', 'item']);
/** a fanfare key: one of FANFARES, or a ROM fanfare by song number ('sgfan:N|fallback': the caught fanfare) */
export const isFanfare = (key) => FANFARES.has(key) || /^sgfan:/.test(String(key)) || /^jingle:\d+$/.test(String(key));   // (integrated v1) tfix-4's sgfan: + the v1 jingle:n keys
/** FireRed trainer classes (Ultra Violet's) -> the SoulGold class of the same role, for battleKey / victoryKey (site mapping; RULES.md "Zones"). */
export const UV_CLASS = Object.freeze({ 81: 50, 84: 32, 85: 68, 87: 31, 89: 50, 90: 38 });
const uvKey = (n, fallback) => (n > 0 ? 'uvsong:' + n + '|' + (fallback || 'town') : fallback || 'town');

/** Everything songFor needs, read once from the ROM. */
export function buildSongPlan({ rom, G, manifest = null }) {
  const pack = G.kit.pack;
  // (zones) one plan per zone: each zone's nodes play their own ROM map music (Kanto's Pallet / Pewter / Route 1 ... songs are its maps' header music)
  const zonePlan = (story, region, Z = null, fb = null, zid = null, sgMart = null) => {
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
    // (story) the overworld of a second-ROM zone: the ROM map's own song, with the SoulGold song of the PLACE it belongs to as the default
    // soundtrack's fallback -- the node whose maps hold it, else the node whose first map is in the same ROM region-map section (a house in Pallet ->
    // Pallet); the same fallback the world map plays at that node
    const secOf = (g, n) => { try { return Z.world.map(g, n).regionSection; } catch (_e) { return -1; } };
    const owMemo = new Map();
    const owNode = (g, n) => {
      const k = g + '.' + n;
      if (!owMemo.has(k)) {
        let nd = region.nodes.find((x) => x.maps.some((m) => m[0] === g && m[1] === n));
        if (!nd) { const s = secOf(g, n); nd = s >= 0 ? region.nodes.find((x) => secOf(x.maps[0][0], x.maps[0][1]) === s) : null; }
        owMemo.set(k, nd ? nd.id : null);
      }
      return owMemo.get(k);
    };
    const owKey = uv ? (music, map) => uvKey(music, fbOf(owNode(map.group, map.num))) : null;
    // the encounter song of the stage's first trainer (SoulGold zones only: the second ROM's trainers are not in this table)
    const encMemo = new Map();
    const stageEnc = (i, starter) => {
      if (uv) return 0;
      const k = i + ':' + starter;
      if (!encMemo.has(k)) { let n = 0; try { const t = story.stages[i].trainers(starter)[0]; n = t ? encounterSong(rom, t.id) : 0; } catch (_e) { n = 0; } encMemo.set(k, n); }
      return encMemo.get(k);
    };
    // (ow-sight) a ROM trainer fought where it stands (battle kind 'trainer'): its class, and (SoulGold zones) its encounter song, as a stage's
    const trainerClasses = (spec) => { let k = -1; try { k = story.trainerAt(spec.id, spec.at).trainer.classId; } catch (_e) { k = -1; } return Number.isInteger(k) && k >= 0 ? [uv ? UV_CLASS[k] || 0 : k] : []; };
    const trainerEnc = (spec) => (uv || !spec ? 0 : encounterSong(rom, spec.id));
    // [martmusic] each town's POKe MART: the music of the mart's own ROM map (MART_ROM room: the map header's song, as a node's), so the shop plays what the
    // ROM plays inside that mart; a zone on the second ROM falls back (SoulGold soundtrack) to SoulGold's own mart song (sgMart: the first Johto mart's)
    const marts = {};
    const mz = zid ? MART_ROM[zid] : null;
    if (mz) for (const nid of Object.keys(mz.nodes)) { const r = mz.nodes[nid].room; try { const n = music(r[0], r[1]); marts[nid] = uv ? uvKey(n, sgMart || 'town') : songKey(n); } catch (_e) { /* no such map in this ROM: the town's song (songFor) */ } }
    return { rom: uv ? 'uv' : 'sg', marts, nodes, fieldSong, stageMap, stageClasses, stageEnc, trainerClasses, trainerEnc, cry, owKey, starters: story.starters.map((x) => x.species), ids: region.nodes.map((n) => n.id), nodeIndex: (id) => (Number.isInteger(id) && id >= 0 && id < region.nodes.length ? id : Math.max(0, region.nodes.findIndex((n) => n.id === id))) };   // a node id, or (pending.node) its index
  };
  let quickClasses = [];
  try { const qm = manifest; const tid = qm && qm.stages ? qm.stages[0].trainer : null; const t = Number.isInteger(tid) ? readTrainer(rom, pack, tid) : null; if (t) quickClasses = [t.classId]; } catch (_e) { quickClasses = []; }
  const zones = {};
  if (G.regions) for (const id of Object.keys(G.regions)) if (G.regions[id].rom !== 'uv') zones[id] = zonePlan(G.regions[id].story, G.regions[id].region, null, null, id);
  const fb = zones.kanto || null;           // the SoulGold songs of Kanto's places (the hidden stand-in zone): the second ROM's zone's fallback
  const sgMart = Object.values(zones).map((z) => Object.values(z.marts)[0]).find(Boolean) || null;      // [martmusic] SoulGold's mart song
  if (G.regions) for (const id of Object.keys(G.regions)) if (G.regions[id].rom === 'uv') zones[id] = zonePlan(G.regions[id].story, G.regions[id].region, G.regions[id], fb, id, sgMart);
  let names = new Map();
  try { names = romSongNames(rom); } catch (_e) { names = new Map(); }
  return { ...zonePlan(G.story, G.region, null, null, G.order && G.order[0] && G.regions && G.regions[G.order[0]] && G.regions[G.order[0]].rom !== 'uv' ? G.order[0] : null), quickClasses, zones, names: Object.fromEntries(names) };
}

/** The ROM's song-name tables (see the header): name -> song index. Empty when the tables are not where they should be. */
export const SONG_NAMES = Object.freeze({ se: Object.freeze({ at: 0x4cc990, count: 269, first: 1 }), mus: Object.freeze({ at: 0x4ccdc4, count: 210, first: 349 }) });
export function romSongNames(rom) {
  const out = new Map();
  for (const t of [SONG_NAMES.se, SONG_NAMES.mus]) {
    for (let i = 0; i < t.count; i++) {
      const p = ptrOf(rom, t.at + 4 * i);
      if (p < 0) continue;
      let e = p; while (e < rom.length && rom[e] !== 0xff && e - p < 40) e++;
      let nm = ''; try { nm = decodeText(rom.subarray(p, e)); } catch (_e) { nm = ''; }
      if (/^(SE|MUS)-[A-Z0-9-]+$/.test(nm) && !out.has(nm)) out.set(nm, t.first + i);
    }
  }
  return out;
}
/** The trainer's ROM encounter music (see the header): the song index, or 0. */
export const ENCOUNTER_TABLE = 0x447620, ENCOUNTER_COUNT = 64;
export function encounterSong(rom, tid) {
  if (!Number.isInteger(tid) || tid < 1 || tid >= TRAINER_TABLE.count) return 0;
  const id = rom[TRAINER_TABLE.offset + tid * TRAINER_TABLE.stride + 29] & 0x7f;
  return id < ENCOUNTER_COUNT ? u16(rom, ENCOUNTER_TABLE + 2 * id) : 0;
}
/** The battle key -> the ROM name of its enemy-phase arrangement. */
export const PHASE_TWIN = Object.freeze({ battle_easy: 'MUS-RG-VS-WILD', battle_normal: 'MUS-RG-VS-TRAINER', battle_hard: 'MUS-RG-VS-GYM-LEADER', battle_final: 'MUS-RG-VS-CHAMPION', battle_villain: 'MUS-VS-AQUA-MAGMA', battle_rival: 'MUS-VS-RIVAL' });
/** The SE names the presentation plays (the key the Ultra Violet soundtrack plays instead, or null). */
export const SE_NAMES = Object.freeze({ phase: ['SE-MUGSHOT', null], walk: ['SE-BRIDGE-WALK', null], ledge: ['SE-LEDGE', null], statUp: ['SE-M-STAT-INCREASE', null], statDown: ['SE-M-STAT-DECREASE', null], caught: ['MUS-CAUGHT', null] });

const T = (key, then = null) => ({ key, then });

/** [credits] PURE: the end credits' song (credits.js phases), found BY ITS NAME in the ROM's song-name tables as the battle sounds are: the Hall of
 *  Fame MUS-HALL-OF-FAME, the staff roll MUS-CREDITS, THE END MUS-END (pokeemerald's three; INFERRED that the hack's GameClear plays these). The Ultra
 *  Violet soundtrack plays the title song; a name the ROM does not have: the title song. */
export function creditsSong(st, plan) {
  const name = !st ? null : st.phase === 'fame' || st.phase === 'party' ? 'MUS-HALL-OF-FAME' : st.phase === 'roll' ? 'MUS-CREDITS' : 'MUS-END';
  const n = name && plan && plan.names ? plan.names[name] : 0;
  return n > 0 ? 'sgsong:' + n + '|title' : 'title';
}

/** PURE: what should be playing for campaign model c. */
/** (slots-emer) is the Reel Time music on (its window up, before Pikachu's reaction)? */
export const slotReelTimeMusic = (G) => !!(G && G.rt && ['enter', 'start', 'up1', 'up2', 'reel', 'check', 'land', 'react'].includes(G.rt.ph));
export function songFor(c, plan0) {
  if (!c) return null;
  const plan = c.run && plan0.zones && plan0.zones[c.run.region] ? { ...plan0, ...plan0.zones[c.run.region] } : plan0;
  const battleClasses = () => (c.battle && c.battle.kind === 'trainer' && c.battle.trainer && plan.trainerClasses ? plan.trainerClasses(c.battle.trainer)   // (ow-sight)
    : c.battle && c.battle.kind !== 'wild' && Number.isInteger(c.battle.stage) && c.battle.stage >= 0 && c.run ? plan.stageClasses(c.battle.stage, c.run.starter) : []);
  // the PRESENTED end (model.js's queued 'over' step: m.scene 'result', m.result.winner), NOT sim.over -- that is set the moment the last command is
  // applied, before its attack, HP drain, faint and "fainted!" line are shown, and the victory music must not run ahead of the picture
  // (tfix-4) ... or the VICTORY / defeat banner (the 'clear' step) that comes before it: the music of the end starts with the banner
  const endStep = (m) => (m && m.cur && (m.cur.k === 'clear' || m.cur.k === 'over') ? m.cur : m && !m.cur && m.queue && m.queue[0] && (m.queue[0].k === 'clear' || m.queue[0].k === 'over') ? m.queue[0] : null);
  const overOf = (m) => (m && m.scene === 'result' && m.result ? m.result : endStep(m) ? { winner: endStep(m).winner } : null);
  switch (c.scene) {
    case 'title': case 'zone': case 'fmode' /* [trackA:fainting] */: case 'starter': return T('title', 'title');
    case 'bag': if (c.bagUi && c.bagUi.from === 'deploy') return songFor({ ...c, scene: 'deploy' }, plan0);   // PREPARATIONS' ITEMS: the battle's song goes on
    // fall through
    case 'world': case 'party': case 'member': case 'pc' /* [catch] */: return c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : T('town');
    case 'profile': return c.prof && c.prof.from === 'world' && c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : T('title', 'title');
    case 'ow': case 'card': case 'chron': {                       // (story) the ROM map's own song: Ultra Violet's (uvKey), or SoulGold's own (songKey)
      if (c.scene === 'ow' && c.owWild) return T(battleKey([]));   // [ow-wild] the ROM starts the wild battle song with the transition (CreateBattleStartTask)
      if (c.scene === 'ow' && c.owCredits) return T(creditsSong(c.owCredits, plan0));   // [credits] the end credits' songs, by their ROM names
      if (c.scene === 'ow' && c.owGear && c.owGear.app === 'radio' && c.owGear.radio && c.owGear.radio.song > 0) return T(songKey(c.owGear.radio.song));   // (gear) the radio station's ROM song
      // [teach] the catching demonstration is the ROM's tutorial BATTLE: the wild battle's song (the site's wild battle key, as every wild battle here)
      // until its caught line starts the ROM's own song (town.js sets ow.music from that line's {PLAY_BGM})
      if (c.ow && c.ow.demo && c.ow.demo.step < 4) return T('battle_easy');
      if (!(c.ow && c.ow.music > 0)) return T('town');
      const z = c.run ? c.run.region : c.zone;
      const zp = plan0.zones && plan0.zones[z];
      // [surfmus] SURF MUSIC ON (the default; SoulGold's option): on the water the ROM's surf song by its name (MUS-SURF; in Kanto MUS-RG-SURF, HGSS's
      // Kanto one), keyed sgsong with the map's own song as the other soundtracks' fallback; OFF keeps the map's song
      // (slots-emer) Reel Time plays MUS-ROULETTE from its start until Pikachu's reaction (ReelTime_Init's PlayNewMapMusic ... StopMapMusic), then
      // the map's song again
      const rtMus = c.scene === 'ow' && slotReelTimeMusic(c.owSlots) && plan0.names ? plan0.names['MUS-ROULETTE'] : 0;
      const surf = (k) => { if (rtMus) return 'sgsong:' + rtMus + '|' + k; if (!(c.scene === 'ow' && c.ow.onWater && c.surfMus !== 'off' && plan0.names)) return k; const n = plan0.names[z === 'johto' ? 'MUS-SURF' : 'MUS-RG-SURF']; return n ? 'sgsong:' + n + '|' + k : k; };
      if (zp && zp.owKey) return T(surf(zp.owKey(c.ow.music, c.ow.map)));
      return z === 'johto' ? T(surf(songKey(c.ow.music))) : (!c.run || c.run.region === 'kanto-uv' || c.zone === 'kanto-uv') ? T(surf(uvKey(c.ow.music, 'town'))) : T('town');
    }
    case 'center': return T('heal', 'pokecenter');
    // [martmusic] the POKe MART: the song of the mart's own ROM map (plan.marts), the same key on every sub-screen (BUY / SELL / the list / the quantity
    // / YES-NO / the clerk's lines), so it plays on with no restart; a story run walking inside that mart plays the same map's song ('ow' above)
    case 'mart': {
      const k = c.shop && plan.marts ? plan.marts[c.shop.node] : null;
      return k ? T(k) : c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : T('town');
    }
    case 'prepmap':                                            // [track-b:prep] PREPARATIONS' map: the deploy screen's song
    case 'deploy': {
      // (ob-music) THE BATTLE HAS STARTED: the ROM starts the battle song WITH the battle transition (pokefirered / pokeemerald BattleSetup_Start*
      // -> PlayMapChosenOrBattleBGM -> GetBattleBGM), never after it, so PREPARATIONS (deploy, its MAP, its ITEMS) already plays the battle's own song
      // -- the very key the battle then asks for, so BEGIN continues it with no restart (the director: same index = no change). It used to play the
      // battle map's header music here (Oak's lab after the rival's encounter music: owner, "no battle music right when first rival battle starts").
      const p = c.pending;
      if (p && p.kind === 'wild') return T(battleKey([]));   // [ow-wild] an overworld encounter (p.owf) too: the wild battle song goes on from the transition
      if (p && p.kind === 'trainer') return T(battleKey(plan.trainerClasses ? plan.trainerClasses(p.trainer) : []));   // (ow-sight) a ROM trainer outside the stages: its battle song (ob-music order)
      if (p && Number.isInteger(p.stage) && p.stage >= 0 && c.run) return T(battleKey(plan.stageClasses(p.stage, c.run.starter)));
      return c.run ? T(plan.nodes[plan.nodeIndex(c.run.at)]) : null;
    }
    case 'battle': {
      const cls = battleClasses(), o = overOf(c.inner);
      if (o) return o.winner === 0 ? T(victoryKey(cls)) : T('defeat', 'result_lose');
      // (ob-music) no encounter music on the stage's opening lines any more: the battle song already started with PREPARATIONS (the ROM order is
      // encounter music -> battle song, never back; the story's own ROM scripts play the encounter music on the overworld before the hand-off)
      return T(stageBattleSong(c.inner, battleKey(cls), plan, 0, !!(c.battle && c.battle.kind === 'wild')));
    }
    case 'story': case 'recruit': case 'caught' /* [catch] */: return T(victoryKey(battleClasses()));
    case 'loot': return T('item', victoryKey(battleClasses()));            // the spoils: the ROM's item fanfare, then the victory music
    case 'gain': {
      // (tfix-4) the EXP bars fill under the victory music; the level-up fanfare plays when the level-up pages come up (FE / HGSS: on the level up)
      const rows = (c.gain && c.gain.rows) || [], v = victoryKey(battleClasses()), filling = !!(c.gain && c.gain.phase === 'fill');
      if (filling) return T(v);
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
      return T(stageBattleSong(c.inner, battleKey(plan.quickClasses), plan, 0, false));
    }
    default: return null;
  }
}

/**
 * PURE: the song of a stage in play (stage model m, its battle key): the trainer's encounter music while the intro is read (enc: its song, 0 = none),
 * the last-foe song, the enemy-phase arrangement, else the battle key itself.
 */
export function stageBattleSong(m, key, plan, enc = 0, wild = false) {
  if (!m) return key;
  if (m.intro && enc > 0) return 'sgsong:' + enc + '|' + key;
  const foes = m.sim ? m.sim.units.filter((u) => u.side === 1) : [];
  const left = foes.filter((u) => u.alive).length;
  if (!wild && foes.length >= 2 && left === 1 && key !== 'battle_hard' && key !== 'battle_final') return 'battle_hard';
  if (m.shownPhase === 1 && plan && plan.names) { const n = plan.names[PHASE_TWIN[key]]; if (n) return 'sgsong:' + n + '|' + key; }
  return key;
}

/** PURE: (keep) the group of a battle song and its enemy-phase arrangement ('phase:' + the battle key), or null for any other song. The director
 *  keeps each song of a group where it was left and picks it up there on the next turn (site choice: a short phase no longer starts the battle
 *  music over; the ROM has no phases). */
export function phaseGroup(key, plan) {
  if (typeof key !== 'string') return null;
  if (PHASE_TWIN[key]) return 'phase:' + key;
  const m = /^sgsong:(\d+)\|(battle_[a-z]+)$/.exec(key);
  return m && PHASE_TWIN[m[2]] && plan && plan.names && plan.names[PHASE_TWIN[m[2]]] === +m[1] ? 'phase:' + m[2] : null;
}

/** PURE: the presentation's sounds a step from stage model ma to mb asks for (see the header): [{ se: music_map key } | { sg: ROM name } |
 *  { cry: species, mode } | { low: true } | { lowStop: true }]. me = the player's side (0 in the campaign). tick: the CLICK setting. */
export function cuesBetween(ma, mb, me = 0, action = null) {
  const out = [];
  if (!mb || !mb.shown) return out;
  const ca = ma && ma.cur, cb = mb.cur;
  const sameStep = !!(ca && cb && ca.k === cb.k && (ca.unit === cb.unit) && (ca.sid === cb.sid));
  if (cb && cb.k === 'banner' && !(ca && ca.k === 'banner' && ca.side === cb.side && ca.turn === cb.turn)) out.push({ sg: 'SE-MUGSHOT' });
  if (cb && cb.k === 'statfx' && !(ca && ca.k === 'statfx' && ca.unit === cb.unit && ca.stat === cb.stat)) out.push({ sg: cb.delta < 0 ? 'SE-M-STAT-DECREASE' : 'SE-M-STAT-INCREASE' });
  if (cb && cb.k === 'useItem' && !(ca && ca.k === 'useItem' && ca.unit === cb.unit)) out.push({ se: 'se_use_item' });
  if (mb.hitAt && !(ma && ma.hitAt && ma.hitAt.sid === mb.hitAt.sid) && !mb.hitAt.hit && !mb.hitAt.smove) out.push({ se: 'se_flee' });
  // the send-out: a unit that appears during a 'sendout' step
  if (cb && cb.k === 'sendout' && ma && ma.shown) {
    for (const id of cb.units) {
      const a = ma.shown[id], b = mb.shown[id];
      if (b && b.visible && !(a && a.visible)) { const u = mb.sim.units.find((x) => x.id === id); if (cb.ball) out.push({ se: 'se_ball_open' }); if (u) out.push({ cry: u.species, mode: 'normal' }); }
    }
  }
  // a step on the map: each new cell of a walk (a ledge: two cells at once)
  if (cb && cb.k === 'walk' && ma && ma.shown && mb.shown[cb.unit]) {
    // a footstep as the unit ARRIVES on each cell (its position lands on the 16-px grid again)
    const a = ma.shown[cb.unit], b = mb.shown[cb.unit], CELLPX = 16;
    if (a && sameStep && b.x % CELLPX === 0 && b.y % CELLPX === 0 && (a.x !== b.x || a.y !== b.y)) out.push(Math.abs(a.oy | 0) > 0 ? { sg: 'SE-LEDGE' } : { sg: 'SE-BRIDGE-WALK' });
  }
  // low HP: one of your units' HP drain has just ended in the red
  if (ca && ca.k === 'drain' && !(cb && cb.k === 'drain' && cb.unit === ca.unit && cb.from === ca.from)) {
    const u = mb.sim && mb.sim.units.find((x) => x.id === ca.unit);
    if (u && u.side === me && ca.to > 0 && ca.to < ca.from && lowHp(ca.to, u.maxHp)) out.push({ low: true });
  }
  if (cb && cb.k === 'endDuel' && !(ca && ca.k === 'endDuel')) out.push({ lowStop: true });
  // the map cursor: a cell moved in the free map (CLICK, the map menu)
  if (action && /^(up|down|left|right)$/.test(action) && ma && ma.mode === 'free' && mb.mode === 'free' && ma.cursor !== mb.cursor && mb.gx && mb.gx.tick === true) out.push({ se: 'se_cursor' });   // [dpad-silent] only when CLICK was turned ON (default OFF)
  // a STATUS card opens: its Pokemon's cry
  if (mb.mode === 'status' && mb.status && !(ma && ma.mode === 'status' && ma.status && ma.status.unit === mb.status.unit)) { const u = mb.sim.units.find((x) => x.id === mb.status.unit); if (u) out.push({ cry: u.species, mode: 'normal' }); }
  return out;
}
/** sound_system.js isLowHp's rule (the red zone: 0 < hp <= max / 5), repeated here so this file stays pure (audio test: the two agree) */
export const lowHp = (hp, max) => Number.isFinite(hp) && Number.isFinite(max) && hp > 0 && max > 1 && hp <= Math.trunc(max / 5);

/** PURE: the campaign's own presentation sounds a step from a to b (cards that open, a recruit, a save): same shape as cuesBetween. */
export function campaignCues(a, b, plan = null) {
  const out = [];
  if (!a || !b) return out;
  if (b.scene === 'member' && b.member && b.run && !(a.scene === 'member' && a.member && a.member.i === b.member.i)) { const m = b.run.roster[b.member.i]; if (m) out.push({ cry: m.species, mode: 'normal' }); }
  if (b.scene === 'recruit' && b.recruit && b.recruit.options && !(a.scene === 'recruit' && a.recruit && a.recruit.cursor === b.recruit.cursor)) { const o = b.recruit.options[b.recruit.cursor]; if (o) out.push({ cry: o.species, mode: 'normal' }); }
  if (b.scene === 'starter' && b.confirm && !(a.scene === 'starter' && a.confirm) && plan) {
    const z = plan.zones && plan.zones[b.zone] ? plan.zones[b.zone] : plan, st = z.starters ? z.starters[b.cur] : null;
    if (Number.isInteger(st)) out.push({ cry: z.cry ? z.cry(st) : st, mode: 'normal' });
  }
  // the EXP screen: SE-EXP as the bars start to fill, SE-EXP-MAX each time a bar fills up (a level)
  if (b.scene === 'gain' && b.gain && b.gain.phase === 'fill' && !(a.scene === 'gain')) out.push({ se: 'se_exp' });
  if (b.scene === 'gain' && a.scene === 'gain' && a.gain && b.gain && a.gain.lvNow && b.gain.lvNow && b.gain.lvNow.some((lv, i) => lv > (a.gain.lvNow[i] | 0))) out.push({ se: 'se_exp_max' });
  const ra = a.run ? a.run.roster.length : 0, rb = b.run ? b.run.roster.length : 0;
  if (b.run && rb > ra && a.scene === 'recruit') out.push({ se: 'se_ball_throw' }, { fan: 'MUS-CAUGHT' });
  if (b.wmsg && !a.wmsg && b.wmsg[0] === word('saved')) out.push({ se: 'se_save' });
  return out;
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
export const ROM_SE = Object.freeze({ se_ball_wobble: 23, se_ball_click: 254, se_ball_block: 134 /* [ballblock] SE_M_DOUBLE_SLAP: BallThrowTrainerBlock's playsewithpan (name table entry 133 = song 134) */ });
/** [teach] PURE: the sound the catching demonstration's ball asks for between two campaign models (town.js ow.demo: sfx + the frame it was set). */
export function demoSoundBetween(a, b) {
  const da = a && a.ow && a.ow.demo, db = b && b.ow && b.ow.demo;
  return db && db.sfx && !(da && da.sfxAt === db.sfxAt) ? db.sfx : null;
}
export const CAUGHT_FANFARE = 531;
export const isFanfareKey = isFanfare;                                     // (integrated v1) one test for both key kinds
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
  // [dpad-silent] a D-pad move makes no sound, in a menu or anywhere (the owner: "the noise on every dpad move")
  return null;
}

/**
 * [tapsound] PURE: did a tap on the picture only POINT (move a cursor, a highlighted row, the camera), with nothing picked? b / a = the campaign
 * model before / after the tap. A difference under any of these keys, at any depth, is pointing; any other difference is a pick.
 */
const POINTED = new Set(['cur', 'cursor', 'mcur', 'row', 'mv', 'yn', 'wsel', 'opt', 'list', 'tapCell', 'cam', 'camGoal', 'camFree', 'press']);
function onlyPointed(x, y) {
  if (x === y) return true;
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) !== Array.isArray(y)) return JSON.stringify(x) === JSON.stringify(y);
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  for (const k of keys) { if (!Array.isArray(x) && POINTED.has(k)) continue; if (!onlyPointed(x[k], y[k])) return false; }
  return true;
}
export function pointedOnly(b, a) { return onlyPointed(b, a); }

/**
 * [tapsound] PURE: the sound of one TAP (a click / touch on the picture; keys and the touch pad's buttons are presses, menuSound). A tap is not
 * always A: the first tap on a cell, a row or a world-map node only moves the cursor there (the second one picks it). So a tap that changed
 * nothing plays nothing; a tap that only pointed plays the cursor sound inside a menu and nothing on the map; a tap that picked something plays
 * the A sound (se_select). Before this rule every tap that changed anything played se_select: every tap on a fresh game's map beeped.
 */
export function tapSound(b, a, inMenu) {
  if (JSON.stringify(b) === JSON.stringify(a)) return null;
  if (pointedOnly(b, a)) return null;                                // [dpad-silent] a tap that only moves a cursor is a cursor move: silent
  return 'se_select';
}

/**
 * [martmusic] PURE: the sound of one press in the story's OVERWORLD (scene 'ow'), as the ROM's field code plays it, or null. The overworld is not a
 * menu: walking, turning and a direction into a wall play nothing, A facing nothing plays nothing, B plays nothing, and talking to someone plays
 * nothing of its own (the person's ROM script plays what it plays: owAudio 'se'). The ROM's sounds (pokeemerald / pokefirered source, as recalled,
 * not checked against a decomp here): the START menu opens with SE-WIN-OPEN (field_control_avatar.c); its cursor, its choice and its close are
 * SE-SELECT (start_menu.c); a message's next page / scroll is SE-SELECT on A or B (text.c TextPrinterWait / ...WithDownArrow), the press that only
 * finishes the printing and the press that closes the last page (the script's waitbuttonpress) are silent; a YES / NO or multichoice: SE-SELECT on a
 * cursor move and on the answer. Returns { se: music_map key } | { sg: ROM SE name }.
 */
export function owSound(b, a, action) {
  if (!action || !b || !a || b.scene !== 'ow') return null;
  if (b.owNote) return null;                                         // a note closing (the saved line): the last page of a message, silent
  if (b.owMenu) {                                                    // the START menu
    if (action === 'up' || action === 'down') return null;          // [dpad-silent] moving the START menu's cursor: silent
    return action === 'a' || action === 'b' || action === 'start' ? { se: 'se_select' } : null;
  }
  if (action === 'start' && a.owMenu) return { sg: 'SE-WIN-OPEN' };
  const ob = b.ow, oa = a.ow;
  if (!ob) return null;
  if (ob.choice) {                                                   // a YES / NO or a multichoice on screen
    const same = !!(oa && oa.choice && oa.choice.kind === ob.choice.kind && JSON.stringify(oa.choice.list) === JSON.stringify(ob.choice.list));
    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') return null;   // [dpad-silent] moving YES / NO's cursor: silent
    if ((action === 'a' || action === 'b') && !same) return { se: 'se_select' };   // answered (a refused answer leaves it open: silent)
    return null;
  }
  if ((action === 'a' || action === 'b') && ob.msg && oa && oa.msg && (oa.msg.sc | 0) > (ob.msg.sc | 0)) return { se: 'se_select' };   // the next page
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
  // 'sgse:N|fb' / 'sgsong:N|fb' / 'sgfan:N|fb': SoulGold song N (an effect / a looping song / a fanfare) with the SoulGold soundtrack, else key fb
  const sgOf = (st, key, mm) => {
    const g = /^sg(se|song|fan):(\d+)(?:\|(.*))?$/.exec(key);
    if (!g) return undefined;
    if (st === 'soulgold') return { index: +g[2], loops: g[1] === 'song', jingle: g[1] === 'fan', label: 'SoulGold song ' + g[2], confidence: 'high' };
    return g[3] ? mm.songFor(st, g[3]) : null;
  };
  const wrapMap = (mm) => ({
    ...mm,
    songFor: (st, key) => {
      const sg = sgOf(st, key, wrapped || mm); if (sg !== undefined) return sg;
      const u = /^uvsong:(\d+)\|(.*)$/.exec(key);
      if (u) return st === 'ultraviolet' ? { index: +u[1], loops: true, jingle: false, label: 'Ultra Violet map music ' + u[1], confidence: 'high' } : wrapped.songFor(st, u[2]);
      const m = /^song:(\d+)$/.exec(key); if (m) return st === 'soulgold' ? { index: +m[1], loops: true, jingle: false, label: 'ROM map music ' + m[1], confidence: 'high' } : null;
      const j = /^jingle:(\d+)$/.exec(key); if (j) return st === 'soulgold' ? { index: +j[1], loops: false, jingle: true, label: 'ROM fanfare ' + j[1], confidence: 'high' } : null;   // [catch-fix]
      return mm.songFor(st, key);
    },
    resolveSong: (st, key) => {
      const g = /^sg(se|song|fan):(\d+)(?:\|(.*))?$/.exec(key);
      if (g) return st === 'soulgold' ? { key, requested: key, index: +g[2], loops: g[1] === 'song', jingle: g[1] === 'fan', label: 'SoulGold song ' + g[2], confidence: 'high' } : (wrapped || mm).resolveSong(st, g[3] || 'town');   // [surfmus] the fallback may be a uvsong key
      const u = /^uvsong:(\d+)\|(.*)$/.exec(key);
      if (u) return st === 'ultraviolet' ? { key, requested: key, index: +u[1], loops: true, jingle: false, label: 'Ultra Violet map music ' + u[1], confidence: 'high' } : wrapped.resolveSong(st, u[2]);
      const m = /^song:(\d+)$/.exec(key); if (m) return st === 'soulgold' ? { key, requested: key, index: +m[1], loops: true, jingle: false, label: 'ROM map music ' + m[1], confidence: 'high' } : mm.resolveSong(st, 'town');
      const j = /^jingle:(\d+)$/.exec(key); if (j) return st === 'soulgold' ? { key, requested: key, index: +j[1], loops: false, jingle: true, label: 'ROM fanfare ' + j[1], confidence: 'high' } : mm.resolveSong(st, 'victory');   // [catch-fix]
      return mm.resolveSong(st, key);
    },
  });
  let wrapped = null;
  const sys = soundMod.createSoundSystem({ page: 'tactics', effects: true, bar: false, input: () => input, storage, enableDomNav, ownNav: true, loadMap: async () => (wrapped = wrapMap(mapMod || await import('../../pokemonarena/js/music_map.js'))), onPanelOpen, onPanelClose });
  const A = { want: null, plan: null, cries: 0, sfx: 0, log: [], low: null, lows: 0, deferred: null, named: {} };
  const note = (rec) => { A.log.push(rec); if (A.log.length > 5000) A.log.shift(); };   // (a whole battle: footsteps and move-animation cues fill 300 in one stage)
  function want(s) {
    const d = sys.director.state();
    // a queued fanfare that has now started: give it back its own 'then'
    if (A.deferred && d.want && d.want.key === A.deferred.key && !d.want.then) { sys.director.set(A.deferred.key, A.deferred.then); A.deferred = null; }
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
    if (s && (!s.then || s.then === s.key) && d.want && isFanfare(d.want.key) && s.key !== d.want.key && d.cur && d.cur.jingle && d.cur.key === d.want.key) {
      A.want = sig;
      note({ op: 'keep', key: s.key, then: s.then || null, jingle: d.cur.key });
      sys.director.set(d.want.key, s.key);
      return;
    }
    // ...and a fanfare asked for while another fanfare the ROM waits on plays (the spoils' item fanfare right after the level-up fanfare): it waits
    // its turn -- the playing one hands over to it, and it then hands over to its own 'then'
    if (s && isFanfare(s.key) && s.then && d.want && isFanfare(d.want.key) && s.key !== d.want.key && d.cur && d.cur.jingle && d.cur.key === d.want.key) {
      A.want = sig; A.deferred = { key: s.key, then: s.then };
      note({ op: 'queue', key: s.key, then: s.then, jingle: d.cur.key });
      sys.director.set(d.want.key, s.key);
      return;
    }
    A.want = sig;
    note({ op: 'want', key: s ? s.key : null, then: s ? s.then : null });
    const group = s ? phaseGroup(s.key, A.plan) : null;
    if (s) sys.director.set(s.key, s.then || undefined, group ? { group } : undefined); else sys.director.stop();
  }
  const sfx = (key) => { sys.sfx(key); A.sfx++; note({ op: 'sfx', key }); };
  // [catch-fix] a catch sound: the ROM's own by its song-table index on the SoulGold soundtrack; the caught click also starts the ROM's caught fanfare,
  // which then hands back to the song that was playing (the fanfare is kept to its end by want()'s fanfare rule)
  const soundtrack = () => { try { return sys.mixer.soundtrack(); } catch (_e) { return null; } };
  function catchSfx(key, fanfare = true) {
    if (!(key in ROM_SE)) { sfx(key); return; }
    if (soundtrack() !== 'soulgold') { if (key === 'se_ball_wobble') sfx('se_ball_bounce'); else note({ op: 'sfx', key, played: false, why: 'soundtrack' }); return; }
    try { sys.director.playEffectIndex(ROM_SE[key], 0); } catch (_e) { /* a sound must never break the game */ }
    A.sfx++; note({ op: 'sfx', key, index: ROM_SE[key] });
    if (key === 'se_ball_click' && fanfare) {
      const d = sys.director.state(), back = d.want && !isFanfareKey(d.want.key) ? d.want.key : null;
      try { sys.director.set('jingle:' + CAUGHT_FANFARE, back || undefined); } catch (_e) { /* ignore */ }
      note({ op: 'jingle', key: 'jingle:' + CAUGHT_FANFARE, then: back });
    }
  }
  /** [martmusic] a ROM script's playse: song N of the zone's own ROM, played by its index when that ROM's soundtrack is the one in use */
  function romSe(e) {
    const z = A.plan && A.plan.zones ? A.plan.zones[e.region] : null, want = z && z.rom === 'uv' ? 'ultraviolet' : 'soulgold', st = soundtrack();
    if (st !== want) { note({ op: 'sfx', key: 'rom:' + e.id, played: false, why: 'soundtrack' }); return; }
    try { sys.director.playEffectIndex(e.id, 0); } catch (_e) { /* a sound must never break the game */ }
    A.sfx++; note({ op: 'sfx', key: 'rom:' + e.id, index: e.id });
  }
  const fanfareOn = () => { try { const d = sys.director.state(); return !!(d && d.want && isFanfareKey(d.want.key)); } catch (_e) { return false; } };
  const cry = (species, mode) => { try { sys.playCry(species, mode); A.cries++; note({ op: 'cry', species, mode }); } catch (_e) { /* a cry must never break the game */ } };
  /** a ROM-named SoulGold sound (romSongNames): silent when the name is not in the ROM or the soundtrack is not SoulGold's */
  const named = (nm, pan) => { const n = A.plan && A.plan.names ? A.plan.names[nm] : 0; note({ op: 'sg', name: nm, index: n || 0, ...(pan ? { pan } : {}) }); if (!n) return null; A.sfx++; try { const h = sys.director.playSfx('sgse:' + n, pan ? { pan } : undefined); A.named[nm] = h; return h; } catch (_e) { return null; } };
  /** (roulette) a ROM sound cut short (m4aSongNumStop): the last one of that name */
  const stopNamed = (nm) => { const h = A.named[nm]; A.named[nm] = null; note({ op: 'sgStop', name: nm }); if (h && typeof h === 'object' && typeof h.stop === 'function') { try { h.stop(); } catch (_e) { /* already silent */ } } };
  const stopLow = () => { const h = A.low; A.low = null; if (h && typeof h === 'object' && typeof h.stop === 'function') { try { h.stop(); } catch (_e) { /* already silent */ } } };
  /** play one cue (cuesBetween / campaignCues); cryOf maps a species to the SoulGold one (a zone on the second ROM) */
  function cue(q, cryOf, after) {
    if (q.se) sfx(q.se);
    else if (q.sg) named(q.sg);
    else if (q.cry) { const sp = cryOf ? cryOf(q.cry) : q.cry; if (sp) cry(sp, q.mode || 'normal'); }
    else if (q.low) { if (!A.low) { A.lows++; note({ op: 'low' }); try { A.low = sys.director.playSfx('se_lowhp') || true; } catch (_e) { A.low = true; } } }
    else if (q.lowStop) { if (A.low) { note({ op: 'lowStop' }); stopLow(); } }
    else if (q.fan) {
      // a ROM fanfare (the caught fanfare): it plays to its end, then the song of the screen it led to (want()'s fanfare rule keeps it)
      const n = A.plan && A.plan.names ? A.plan.names[q.fan] : 0;
      if (!n) return;
      const nxt = A.plan ? songFor(after, A.plan) : null;
      const key = 'sgfan:' + n + '|' + (nxt ? nxt.key : 'victory');
      note({ op: 'fan', key });
      sys.director.set(key, nxt ? nxt.key : undefined);
      A.want = key + '>' + (nxt ? nxt.key : '');
    }
  }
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
      for (const e of effects || []) if (e.type === 'owAudio' && e.kind === 'se' && e.id > 0) romSe(e);   // [martmusic] the ROM script's playse
      // (slots-emer) (roulette) the Game Corner games' own sounds by their ROM names; a coin's SE-PIN waits out a fanfare (IsFanfareTaskInactive)
      for (const e of effects || []) {
        if (e.sound && !(e.quiet === 'fanfare' && fanfareOn())) named(e.sound, e.pan);
        if (e.stop) stopNamed(e.stop);
        if (e.cry && e.type && /^roulette/.test(e.type)) cry(e.cry, 'normal');   // (roulette) Shroomish's or Taillow's cry (the species by number)
        if (e.fan) cue({ fan: e.fan }, null, after);
      }
      for (const e of effects || []) if (e.type === 'owAudio' && e.kind === 'cry' && e.id > 0) { const zz = A.plan && A.plan.zones ? A.plan.zones[e.region] : null; const sp = zz && zz.cry ? zz.cry(e.id) : e.id; if (sp) cry(sp, 'normal'); }
      const h = hitSoundBetween(before && before.inner, after && after.inner);
      if (h) sfx(h);
      const cs = catchSoundBetween(before && before.inner, after && after.inner); if (cs) catchSfx(cs);
      const ds = demoSoundBetween(before, after); if (ds) catchSfx(ds, false);   // [teach] the catching demonstration's ball (its caught song is the line's own)   // [catch] [catch-fix] the ROM's own wobble / click / fanfare
      const z = after && after.run && A.plan && A.plan.zones ? A.plan.zones[after.run.region] : null;      // a zone on the second ROM: its SoulGold twin's cry
      const cryOf = z && z.cry ? z.cry : null;
      const ib = before && before.inner, ia = after && after.inner;
      const inBattle = after && (after.scene === 'battle' || after.scene === 'quick');
      if (inBattle && ib && ia) for (const q of cuesBetween(ib, ia, 0, action)) cue(q, cryOf, after);
      if (A.low && !inBattle) stopLow();
      for (const q of campaignCues(before, after, A.plan)) cue(q, cryOf, after);
      for (const cr of criesBetween(before, after)) { const sp = z && z.cry ? z.cry(cr.species) : cr.species; if (!sp) continue; cry(sp, cr.mode); if (cr.mode === 'faint') sfx('se_faint'); }     // the Arena's faint: the cry and SE se_faint
      // [martmusic] the story's overworld is no menu: its own rule (owSound); every other screen keeps the menu sounds
      if (action && before && before.scene === 'ow') { const q = owSound(before, after, action === 'tap' ? 'a' : action); if (q) cue(q, null, after); }
      else if (action === 'tap') { const se = tapSound(before, after, inMenu); if (se) sfx(se); }   // [tapsound] a tap on the picture: A only when it picked something
      else if (action) { const se = menuSound(action, JSON.stringify(before) !== JSON.stringify(after), inMenu); if (se) sfx(se); }
    },
    /** VERSUS: after a press / tick of the match or the lobby (b / a = boot.js snapshots: { inner, sig }) -- hit sounds, faint cries, menu sounds */
    stepVersus(b, a, action, inMenu) {
      const h = hitSoundBetween(b && b.inner, a && a.inner);
      if (h) sfx(h);
      if (b && a && b.inner && a.inner) for (const q of cuesBetween(b.inner, a.inner, a.me === undefined ? 0 : a.me, action)) if (!q.low) cue(q, null, null);
      const f = faintStart(b && b.inner, a && a.inner);
      if (f) { cry(f.species, 'faint'); sfx('se_faint'); }
      if (action) { const se = menuSound(action, !!(b && a && b.sig !== a.sig), inMenu); if (se) sfx(se); }
    },
    openPanel: (done) => sys.openPanel(done),
    /** a sound named by the page (a move animation's own sound: anim.js; a ROM song-table index) */
    effectIndex(index, pan) { note({ op: 'anim', index }); A.sfx++; try { sys.director.playEffectIndex(index, pan); } catch (_e) { /* ignore */ } },
    cry: (species, mode) => cry(species, mode),
    state: () => ({ want: A.want, cries: A.cries, sfx: A.sfx, lows: A.lows, low: !!A.low, log: A.log.slice(), sys: sys.state() }),
  };
}
