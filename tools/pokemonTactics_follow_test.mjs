// tools/pokemonTactics_follow_test.mjs -- OPTIONS > FOLLOWERS (SoulGold's option; RULES.md "Followers"): OFF (the default) keeps today's overworld;
// ON, the first Pokemon with HP walks a tile behind the player in its own ROM follower sprite, taking each tile the player leaves, a step with each
// of the player's; after a battle, a door or a warp it waits in its ball and comes out on the player's first step (ball frames, then white); it goes
// back in as the player starts to surf; its picture and its 1 px bob turn on the game's own clock (follower_ball.js, RULES.md "Followers"); none on
// the Kanto zone (its ROM has no follower sprites).
//   node tools/pokemonTactics_follow_test.mjs
// NOTHING ROM-DERIVED IS WRITTEN HERE: the guide's line and the sprite are read from the ROM at run time.
import { makeCounter, J } from './pokemonTactics_lib.mjs';
import { buildJohtoGame, buildStoryGame, makeDriver, playOpening, JOHTO } from './pokemonTactics_story_lib.mjs';
import { word } from '../pokemonTactics/js/words.js';
import { readBall, ballGfxAt, BALLS } from '../pokemonTactics/js/follower_ball.js';
import { memberOfCatch } from '../pokemonTactics/js/pc.js';

const c = makeCounter('followers');
const G = await buildJohtoGame();
if (!G) { console.log('SKIP: no ROM'); c.finish(); process.exit(0); }
const C = G.C;

/* ---- 1. the OPTIONS row ---- */
{
  const m = { ...C.init({ seed: 1 }), scene: 'options', opt: 0 };
  const rows = C.view(m).title.menu.rows, ids = rows.map((r) => r.id), i = ids.indexOf('follow');
  c.ok(i === ids.indexOf('lvcap') + 1 && rows[i].label === word('followOff'), 'FOLLOWERS follows LEVEL CAPS (as in SoulGold), OFF by default', J(ids));
  const o = C.press({ ...m, opt: i }, 'a');
  c.ok(o.model.follow === 'on' && o.effects.some((e) => e.type === 'followers' && e.value === 'on'), 'A: ON (saved by the page)', J(o.effects));
  c.eq([C.init({ seed: 1, follow: 'on' }).follow, C.init({ seed: 1, follow: 1 }).follow, C.init({ seed: 1 }).follow], ['on', 'off', 'off'], 'the page hands it back; anything else: OFF');
  const t = G.kit.lines.opt('optFollow'), gd = C.view(C.press({ ...m, opt: i }, 'select').model).title.guide;
  c.ok(typeof t === 'string' && /^Shows your first usable Pok/.test(t) && gd && gd.rom && gd.lines.join('\n') === t, 'its guide: the ROM\'s own line', J(gd));
}

/* ---- 1b. the balls (read from the ROM) and the ball a catch keeps ---- */
{
  const pics = []; let ok = true;
  for (let b = 1; b <= BALLS; b++) { let r = null; try { r = readBall(G.kit.rom, b); } catch (e) { r = null; } if (!r || r.w !== 16 || r.h !== 32 || r.frames.length !== 5 || !r.frames.every((f) => f.length === 16 * 32 * 4 && f.some((v, i) => i % 4 === 3 && v))) ok = false; else pics.push(Buffer.from(r.frames[0]).toString('base64')); }
  c.ok(ok && new Set(pics).size === BALLS, 'each of the 27 balls: five 16 x 32 frames of its own, read from the ROM', J([ok, new Set(pics).size]));
  c.eq([ballGfxAt(0), ballGfxAt(1), ballGfxAt(2) - ballGfxAt(BALLS) !== 0], [ballGfxAt(1), ballGfxAt(99), true], 'ball 0 and anything unknown: the POKE BALL\'s graphics');
  const m = memberOfCatch(G.kit.pack, { species: 16, level: 5, hp: 10, maxHp: 20, held: 0, ball: 7, item: 0 }, null);
  c.eq([m.ball, memberOfCatch(G.kit.pack, { species: 16, level: 5, maxHp: 20 }, null).ball], [7, undefined], 'a catch keeps the ball it was caught in (none given: none kept, its follower uses the POKE BALL)');
}

/* ---- 2. New Bark Town, after the friend's battle ---- */
const d = makeDriver(G, 7, JOHTO);
const p = (dd, _n, ans) => dd.scene(ans);
d.newGame(); d.fx.length = 0; d.tick(30);
d.go(9, 3); p(d, 'clock'); d.go(9, 2); d.go(10, 3); p(d, 'mom', null, 3); d.door(0); p(d, 'marill');
d.walk(10, 9); d.step('up'); d.walk(6, 7);
const o = d.c.ow.objs.find((q) => q.id === 5); d.go(o.x, o.y + 2); d.go(o.x, o.y + 1); d.face('up'); d.press('a');
p(d, 'starter', (ch) => (ch.kind === 'starter' ? 1 : ch.cur), 1); d.walk(8, 6); p(d, 'errand'); d.walk(6, 12); p(d, 'aide'); d.step('down'); p(d, 'friend');
d.c.run.roster = [{ ...d.c.run.roster[0], level: 12 }];
c.eq(d.fight(), 'won', 'the friend\'s battle is won'); p(d, 'friend_after', null, 2); d.tick(30); d.card(); d.idle();
c.ok(d.c.scene === 'ow' && d.c.ow.map.group === 0 && d.c.ow.map.num === 0, 'New Bark Town, the overworld idle', J(d.c.ow && d.c.ow.map));
const snap = structuredClone(d.c);
const fol = () => (d.view().ow.actors || []).find((a) => a.follower) || null;
const pl = () => (d.view().ow.actors || []).find((a) => a.player);
const same = (a, b) => a.every((v, k) => v === b[k]);

d.c = structuredClone(snap); d.c.follow = 'off';
d.step('left'); const offFrame = G.render(d.c).rgba;
c.ok(!fol() && !d.c.fol, 'OFF: nobody follows');

d.c = structuredClone(snap); d.c.follow = 'on'; d.tick();
c.ok(!fol() && d.c.fol && d.c.fol.inBall, 'ON: after the battle the follower waits in its ball (not drawn), as the game keeps it after a battle or a door', J(d.c.fol));
const p0 = [d.c.ow.player.x, d.c.ow.player.y], lead = d.c.run.roster.find((m) => m.hp === undefined || m.hp > 0);
const tag = (f) => (f ? (f.ballFrame !== undefined ? 'b' + f.ballFrame : f.white ? 'W' : 'M') : '-');
// [follow-ball] the first step: it comes out of its ball on the tile the player leaves (the game: ball frames 1, 2, 3, a blank frame, two white frames)
d.press('left'); const rel = [], relAt = [];
for (let k = 0; k < 8; k++) { const f = fol(); rel.push(tag(f)); if (f) relAt.push(f.x === p0[0] * 16 && f.y === p0[1] * 16 && (f.ballFrame === undefined || f.ball === (lead.ball || 1))); d.tick(); }
c.eq(rel, ['b1', 'b2', 'b3', '-', 'W', 'W', 'M', 'M'], 'the first step: out of its ball frame by frame, as on the running game', J(rel));
c.ok(relAt.length === 7 && relAt.every(Boolean), 'all on the tile the player leaves, in the ball it was caught in (none recorded: the POKE BALL)', J(relAt));
c.ok(d.view().ow && (() => { const f = fol(); let pic = null; try { pic = G.render(d.c).rgba; } catch (e) { pic = null; } return f && pic; })(), 'drawn mid-step (the scene draws the ball and the white picture)');
for (let i = 0; i < 40 && d.c.ow.player.walk; i++) d.tick();
const F = fol();
c.ok(F && F.x === p0[0] * 16 && F.y === p0[1] * 16 && (F.gfx & 0x1fff) === lead.species && (F.gfx & 0x4000), 'ON: after a step left the lead Pokemon stands on the tile the player left, in its follower sprite', J(F));
let spr = null; try { spr = G.regions[JOHTO].world.ow.walker(F.gfx, 'left', 0); } catch (e) { spr = null; }
c.ok(spr && spr.width > 0, 'its sprite is the ROM\'s', J(spr && [spr.width, spr.height]));
c.ok(!same(G.render(d.c).rgba, offFrame), 'ON: it is drawn (the picture differs from OFF\'s)');
// [follow-anim] standing: from the frame the last step ended (e) its bob turns at e + 6 and every 8, its picture at e + 7 and every 16
{
  const e = d.c.tick, chg = []; let last = null;
  for (let k = 0; k <= 24; k++) { const f = fol(), v = [f.frame, f.bob | 0]; if (last && v[0] !== last[0]) chg.push('g' + k); if (last && v[1] !== last[1]) chg.push('b' + k); last = v; d.tick(); }
  c.eq([d.c.fol.an.mode, d.c.fol.an.at, chg.join(' ')], ['idle', e, 'b6 g7 b14 b22 g23'], 'standing: the bob every 8 frames from e + 6, the picture every 16 from e + 7 (the game\'s clock)', J(chg));
}
// a step down: it walks into the tile the player leaves, with the player's step; from standing its picture is set to the stand frame the frame
// after the step starts and turns to the walk frame at s + 7 (a 16-frame step), the bob turning at s + 2 and s + 10
const p1 = [d.c.ow.player.x, d.c.ow.player.y];
d.press('down'); const s0 = d.c.tick, seq = [];
for (let k = 0; k <= 12; k++) { const f = fol(); seq.push([f.frame, f.bob | 0]); if (k === 4) { const mid = f, P1 = pl(); c.ok(mid && P1 && mid.x > p1[0] * 16 && mid.x < p1[0] * 16 + 16 && mid.y === p1[1] * 16, 'mid-step: it walks toward the player\'s old tile', J([mid, P1])); } d.tick(); }
{
  const g = seq.map((v) => v[0]), b = seq.map((v) => v[1]), turns = (a) => a.map((v, k) => (k && v !== a[k - 1] ? k : -1)).filter((k) => k > 0);
  c.ok(g.slice(1, 7).every((v) => v === 0) && g[7] === 1 && turns(b).join() === '2,10' && d.c.fol.an.at === s0, 'the step from standing: stand frame from s + 1, walk frame at s + 7; bob at s + 2 and s + 10', J(seq));
}
d.idle();
const F2 = fol();
c.ok(F2 && F2.x === p1[0] * 16 && F2.y === p1[1] * 16 && F2.dir === 'left', 'the step done: it stands on that tile, facing the way it walked', J(F2));
// the next step: it follows into the tile left again (the trail: every turn the player made)
const p2 = [d.c.ow.player.x, d.c.ow.player.y]; d.step('right');
c.ok(fol() && fol().x === p2[0] * 16 && fol().y === p2[1] * 16 && fol().dir === 'down', 'the next step (right): it turns the corner after the player', J([fol(), pl()]));
// [follow-ball] surfing: it goes back into its ball on its tile as the player sets off onto the water (the game: four white frames, ball frames
// 4, 3, 2, 1, frame 0 for four), rides in it while the player surfs, and comes out again on the first step on land after the shore
{
  d.c = structuredClone(snap); d.c.follow = 'on'; d.tick();
  const r1 = d.go(23, 12), r2 = d.go(24, 12); d.face('right'); d.idle();
  const st = d.c.run.story && d.c.run.story[Object.keys(d.c.run.story).find((k) => d.c.run.story[k] && d.c.run.story[k].items)];   // (the run as it stands now)
  const at = [d.c.fol && d.c.fol.x, d.c.fol && d.c.fol.y];
  if (st) st.items = { ...st.items, 684: 1 };
  d.press('right'); const rec = [], recAt = [];
  for (let k = 0; k < 14; k++) { const f = fol(); rec.push(tag(f)); if (f) recAt.push(f.x === at[0] * 16 && f.y === at[1] * 16); d.tick(); }
  c.eq([r1, r2, d.c.ow.player.walk && d.c.ow.player.walk.dir, rec.join(' ')], ['there', 'there', 'right', 'W W W W b4 b3 b2 b1 b0 b0 b0 b0 - -'], 'stepping onto the water: back into its ball frame by frame on its own tile', J([r1, r2, rec]));
  c.ok(recAt.length === 12 && recAt.every(Boolean), 'all on the tile it stood on', J(recAt));
  d.idle(); d.step('right'); c.ok(!fol() && d.c.fol.inBall, 'surfing: it rides in its ball', J(d.c.fol));
  d.step('left'); d.step('left'); c.ok(!fol() && d.c.fol.inBall && d.c.ow.player.x === 24, 'back on the shore: still in its ball', J([d.c.ow.player, d.c.fol]));
  d.idle(); d.press('left'); const rel2 = []; for (let k = 0; k < 7; k++) { rel2.push(tag(fol())); d.tick(); }
  c.eq(rel2.join(' '), 'b1 b2 b3 - W W M', 'the first step on land: out of its ball again, on the tile the player leaves');
}
// its lead: a fainted first member is passed over
d.c.run.roster = [{ ...d.c.run.roster[0], hp: 0 }, { ...d.c.run.roster[0], species: 16 }];
c.eq(fol() && fol().gfx & 0x1fff, 16, 'the first member with HP is the one that follows');
// the Kanto zone: none
{
  const K = await buildStoryGame(); const dk = makeDriver(K, 7); playOpening(dk, { ball: 6 }); dk.card(); dk.idle(); dk.c.follow = 'on'; dk.step('up'); dk.step('down');
  c.ok(!(K.C.view(dk.c).ow.actors || []).some((a) => a.follower), 'the Kanto zone (Ultra Violet\'s ROM, no follower sprites): nobody follows');
}
c.finish();
