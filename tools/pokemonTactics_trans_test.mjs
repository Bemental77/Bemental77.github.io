// tools/pokemonTactics_trans_test.mjs -- NO FLASHES, NO CUTS (the owner, on the live game: "screens and boxes flash and abrupt transions are shitty").
//
//   node tools/pokemonTactics_trans_test.mjs            (needs the SoulGold ROM; the play-through part needs the Ultra Violet ROM, else it is skipped)
//
// What is checked:
//   present.js against the ROM's own code (pret/pokefirered):
//     - palette.c BlendPalette: a 5-bit channel moved by (target - c) * y >> 4; BeginNormalPaletteFade delay 0 = 2 a frame = 8 frames to black
//     - a field screen change: 8 frames out (each darker, the last black), the game held still meanwhile, 8 frames in, ending on the new picture exactly
//     - battle_transition.c: the trainer battle (the first rival battle: Lv5 against Lv5) plays the intro (32 frames toward RGB(11,11,11)) and
//       B_TRANSITION_ANGLED_WIPES; the wedges only ever close and the last frame is black; SLICE ends at 240
//     - a move's cut-in fades in / out at delay -2 (4 frames)
//   the play-through (pokemonTactics_trans_capture.mjs: title -> chapter card -> Pallet -> Oak's lab -> the first rival battle -> its end -> chapter 2,
//   every frame as the page draws it):
//     - CUT: no screen replaced by another in one frame with no fade between
//     - BOX: no box / window drawn for ONE frame between two others (the message box closed for a frame between two lines; the turn tag between the
//       battle windows and the phase banner) -- model.js step boundaries
//     - BLIP: no single frame differing from both neighbours while they match
//     - BLACK: no 1-2 black frames outside a fade
import { makeCounter, tmod, J } from './pokemonTactics_lib.mjs';
import { capture } from './pokemonTactics_trans_capture.mjs';

const c = makeCounter('trans');
let P = null;
try { P = await tmod('present.js'); } catch (e) { P = null; }
c.ok(!!P, 'present.js exists: every screen change goes through the ROM fade / battle transition (else each one is a one-frame cut)');

if (P) {
  // palette.c BlendPalette
  c.eq([P.blend5(248, 8, 0), P.blend5(248, 16, 0), P.blend5(0, 16, 31), P.blend5(80, 2, 11)], [123, 0, 255, 82], 'BlendPalette on 5-bit channels (31 -> 15 at y 8, 0 at 16; 0 -> 31 white; 10 -> 10 + (1*2>>4)=10)');
  const W = 240, H = 160, N = W * H;
  const solid = (r, g, b) => { const a = new Uint8Array(N * 4); for (let i = 0; i < N * 4; i += 4) { a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 255; } return { width: W, height: H, rgba: a }; };
  const A = solid(248, 200, 120), B = solid(40, 160, 248);
  // a field change
  {
    const pr = P.createPresenter();
    pr.frame(A, 'ow');
    const outs = [], held = [];
    let f = pr.frame(B, 'world'); outs.push(f.rgba[0]); held.push(pr.holding());
    for (let i = 0; i < 20; i++) { pr.step(); f = pr.frame(B, 'world'); outs.push(f.rgba[0]); held.push(pr.holding()); }
    const rom = (c8, y) => { const c5 = c8 >> 3, v = c5 + (((0 - c5) * y) >> 4); return (v << 3) | (v >> 2); };   // palette.c, written out here on its own
    c.eq(outs.slice(0, 8), [2, 4, 6, 8, 10, 12, 14, 16].map((y) => rom(248, y)), 'field fade out: 8 frames, delta 2 a frame (palette.c), the last black');
    c.eq(outs[7], 0, 'the fade out ends black');
    c.eq(held.slice(0, 8).every(Boolean) && !held[8], true, 'the game is held while the old screen leaves (8 frames), then runs', J(held));
    c.eq(outs.slice(8, 17), [14, 12, 10, 8, 6, 4, 2, 0].map((y) => rom(40, y)).concat([40]), 'field fade in: 8 frames from black, ending on the new picture exactly', J(outs.slice(8, 17)));
    c.eq(pr.busy(), false, 'the fade is over after 16 frames');
  }
  // the first rival battle: trainer, Lv5 against Lv5 -> ANGLED_WIPES
  {
    const plan = P.planFor('ow:4.3', 'deploy:4.3', () => ({ battle: 'trainer', foeLv: 5, myLv: 5 }));
    c.eq([plan.kind, plan.rom], ['wipes', 'ANGLED_WIPES'], 'the first rival battle (Lv5 vs Lv5) plays B_TRANSITION_ANGLED_WIPES (battle_setup.c GetTrainerBattleTransition)');
    const wipes = P.angledWipeFrames();
    let closesOnly = true;
    for (let k = 1; k < wipes.length; k++) for (let y = 0; y < H; y++) { const w0 = wipes[k - 1][y * 2 + 1] - wipes[k - 1][y * 2], w1 = wipes[k][y * 2 + 1] - wipes[k][y * 2]; if (w1 > w0) closesOnly = false; }
    c.ok(closesOnly, 'ANGLED_WIPES: the open span of every scanline only ever shrinks (no frame reopens a wiped part)');
    const last = wipes[wipes.length - 1]; let open = 0; for (let y = 0; y < H; y++) open += Math.max(0, last[y * 2 + 1] - last[y * 2]);
    c.eq(open, 0, 'ANGLED_WIPES ends with the screen black (FadeScreenBlack)');
    c.ok(wipes.length >= 7 && wipes.length < 120, 'ANGLED_WIPES is 7 wedges of 16 steps a frame', wipes.length);
    const sl = P.sliceFrames(); c.eq(sl[sl.length - 1], 240, 'SLICE ends at 240');
    c.eq(P.planFor('ow:4.3', 'battle:4.3', () => ({ battle: 'wild', foeLv: 2, myLv: 5 })).kind, 'slice', 'a wild battle below your level plays SLICE');
    // the presenter: intro toward grey, then the wedges, then black, then the battle from black
    const pr = P.createPresenter(); pr.frame(A, 'ow:4.3');
    const seq = []; let f = pr.frame(B, 'deploy:4.3', () => ({ battle: 'trainer', foeLv: 5, myLv: 5 })); seq.push(Uint8Array.from(f.rgba));
    while (pr.busy()) { pr.step(); f = pr.frame(B, 'deploy:4.3'); seq.push(Uint8Array.from(f.rgba)); }
    const g = seq[7]; c.eq([g[0], g[1], g[2]], [P.blend5(248, 16, 11), P.blend5(200, 16, 11), P.blend5(120, 16, 11)], 'battle intro: the picture reaches RGB(11,11,11) at frame 8 (Task_Intro, 2 a frame)');
    const outN = 32 + wipes.length, blackAt = seq[outN - 1]; let lit = 0; for (let i = 0; i < N * 4; i += 4) if (blackAt[i] | blackAt[i + 1] | blackAt[i + 2]) lit++;
    c.eq(lit, 0, 'the battle transition ends black before the battle screen appears');
    c.eq(Array.from(seq[seq.length - 1].subarray(0, 3)), [40, 160, 248], 'then the battle screen fades in from black to its own picture');
  }
  // a move's cut-in: delay -2 -> 4 frames each way
  { const plan = P.planFor('battle:map', 'cut'); c.eq([plan.out, plan.inn], [4, 4], 'a move cut-in fades 4 frames out and 4 in (BeginNormalPaletteFade delay -2)'); }
  // a menu or a box over the same screen is the same key (no fade): the ROM opens its windows at once
  c.eq(P.keyOf({ scene: 'battle', inner: { scene: 'map', menu: { rows: [] } } }) === P.keyOf({ scene: 'battle', inner: { scene: 'map' } }), true, 'a menu over the map does not fade the map');
}

// the play-through, frame by frame
const r = await capture({ presenter: !!P, strips: false, label: 'trans-test' });
if (!r) console.log('SKIP: no Ultra Violet ROM -- the play-through part did not run');
else {
  c.ok(r.ok, 'the opening plays to chapter 2', J(r.log && r.log.slice(-3)));
  const by = (k) => r.events.filter((e) => e.kind === k);
  c.eq(by('CUT').map((e) => e.from + '>' + e.to), [], 'no screen change is a one-frame CUT (title, chapter card, PREPARATIONS, the battle, its end, the story)');
  c.eq(by('BOX').map((e) => e.at + ':' + e.from), [], 'no box drawn for one frame between two others (model.js step boundaries)');
  c.eq(by('BLIP').map((e) => e.at + ':' + e.scene), [], 'no single-frame blip');
  c.eq(by('BLACK').filter((e) => !e.busy).map((e) => e.at + ':' + e.scene), [], 'no black frame outside a fade');
  if (P) {
    const plans = r.plans.map((p) => p.from + '>' + p.to + ':' + p.kind);
    c.ok(plans.some((p) => /^ow>deploy:wipes$/.test(p)), 'the first rival battle starts with the battle transition (ANGLED_WIPES)', J(plans));
    c.ok(plans.some((p) => /^deploy>battle.*:fade$/.test(p)), 'PREPARATIONS -> the battle fades', J(plans));
  }
}
c.finish();
