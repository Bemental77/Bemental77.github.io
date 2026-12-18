// tools/pokemonTactics_story_gymbadge_test.mjs -- (playtest:gymbadge) A JOHTO GYM WON THROUGH ONE OF ITS TRAINERS GIVES THE BADGE. The owner: "look for
// more issues like the nugget rocket, getting stuck on brock and the path to cerulean, places that feel like its soft locked".
// A Gym's stage holds its trainers and its leader; a trainer who spots the player (or is talked to) starts the whole stage, and the leader is beaten
// in it. That trainer is one of the leader beat's alt triggers, so the beat was counted seen by the trainer's script, the leader's own post-battle
// script (the badge, the TM) never ran, and the next chapter waited on the badge: after Morty, Ecruteak's friend never came and the story stopped
// (talking to Morty again was the only way on, and nothing said so). Now the leader's post-battle script runs headless when its effects are missing.
//   For Bugsy, Whitney, Morty and Chuck: a save at the Gym's stage CONTINUEd and the chapter played as a player (the suite's autoplay) to the next
//   chapter: the moment the leader's beat is seen with the stage won, the Gym's badge (the one a world-map win of the stage adds, settle) is held,
//   and it is still held when the next chapter starts (Whitney cries first and gives hers when talked to after: only the second is checked for her).
//   Morty's Gym is won through one of its trainers (a trainer spots the player on the way to Morty): the case this test is for.
//   node tools/pokemonTactics_story_gymbadge_test.mjs
import fs from 'node:fs';
import { makeCounter, J, tmod, tfile } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, makeDriver, beatFile, storyWithParts, JOHTO } from './pokemonTactics_story_lib.mjs';
import { createAutoplay } from './pokemonTactics_story_autoplay.mjs';

const c = makeCounter('story gym badge');
const P = await tmod('progress.js');
const { mapConnections } = await tmod('town.js');
const G = await buildJohtoGame({ parts: true });
if (!G) { console.log('SKIP: no Johto ROM'); c.finish(); process.exit(0); }
const R = G.regions[JOHTO], M = R.storyMode, pack = R.pack, ST = R.story.stages;
const STARTER = 155;
const DEF = new Map(JSON.parse(fs.readFileSync(tfile('story.part.johto-2.json'), 'utf8')).stages.map((s) => [s.id, s]));   // the Gyms' stages: trainers, the leader (ai boss)
const SM = JSON.parse(fs.readFileSync(tfile('story.manifest.json'), 'utf8'));
const bf = (await storyWithParts(SM, { [JOHTO]: beatFile(JOHTO) })).beatFiles[JOHTO];
const saveAt = (k) => P.decodeSave(pack, JSON.stringify({ v: P.SAVE_SCHEMA, kind: 'tactics.campaign', run: { starter: STARTER, roster: [P.newMember(pack, STARTER, 40)], cleared: k, at: 'newbark', bag: {}, region: 'johto' }, battle: null, at: 1 }), ST.length, G.saveWorld);
const badgeFlags = (S) => Object.keys(S.flags).map(Number).filter((f) => f >= 0x990 && f < 0x9a0 && S.flags[f]).sort((a, b) => a - b);
const beatOf = (stage) => M.B.beats.find((b) => b.kind === 'battle' && b.stage === stage);
const chOf = (beatId) => bf.chapters.find((ch) => ch.beats.some((x) => x.id === beatId));

const viaTrainer = [];
for (const [gym, leader] of [['azalea-gym', 'Bugsy'], ['goldenrod-gym', 'Whitney'], ['morty-gym', 'Morty'], ['cianwood-gym', 'Chuck']]) {
  const k = ST.findIndex((s) => s.id === gym), st = DEF.get(gym), boss = st.trainers.find((t) => t.ai === 'boss'), b = beatOf(gym);
  const ch = chOf(b.id), next = bf.chapters[bf.chapters.indexOf(ch) + 1].id;
  const was = badgeFlags(M.settle({ cleared: k, starter: STARTER, seed: 1 }));
  const want = badgeFlags(M.settle({ cleared: k + 1, starter: STARTER, seed: 1 })).filter((f) => !was.includes(f));   // the Gym's own badge
  const late = leader === 'Whitney';   // her ROM script has her cry first: the badge comes when she is talked to after (whitney-cry), not at the win
  const d = makeDriver(G, 11, JOHTO);
  d.c = G.C.init({ seed: 11, saved: saveAt(k) }); d.press('a');
  d.c.run.roster = [STARTER, 248, 149, 6, 130, 65].map((sp) => P.newMember(pack, sp, 60));
  // the trainer the Gym's battle was started by (the stage's trainer whose ROM trainer id the battle carries)
  let fought = null; const fight0 = d.fight;
  d.fight = (...a) => { const t = d.c.owBattle && d.c.owBattle.trainer, o = st.trainers.find((x) => x.id === t); if (o && fought === null) fought = o.object; return fight0(...a); };
  let at = null;
  const AP = createAutoplay(G, d, JOHTO, bf, { fieldScripts: [0x336f92, 0x3372c9, 0x33708d], connections: mapConnections,
    onBeat: (id, dd) => { if (id === b.id && !at) at = { cleared: dd.c.run.cleared, badges: badgeFlags(dd.S()) }; } });
  const r = AP.play({ stopAt: next });
  c.ok(r.chapter === next, leader + ': the Gym\'s chapter is played from a save at its stage to the next chapter (' + next + ')', r.log.slice(-4).join(' | '));
  c.ok(!!at && at.cleared === k + 1, leader + ': the leader\'s beat is seen once the Gym\'s stage is won', J(at && at.cleared));
  c.ok(want.length === 1, leader + ': a world-map win of the Gym gives one badge', J(want));
  if (!late) c.eq(at && at.badges.filter((f) => want.includes(f)), want, leader + ': the moment the Gym is won, its badge is given (the trainer fought: object ' + fought + (fought === boss.object ? ', the leader' : ', a Gym trainer') + ')');
  if (fought !== null && fought !== boss.object) viaTrainer.push(leader);
  c.eq(badgeFlags(d.S()).filter((f) => want.includes(f)), want, leader + ': the badges are kept to the next chapter');
}
c.ok(viaTrainer.includes('Morty'), 'Morty\'s Gym is won through one of its trainers (the case this test is for)', J(viaTrainer));
console.log('won through a Gym trainer: ' + J(viaTrainer));
c.finish();
