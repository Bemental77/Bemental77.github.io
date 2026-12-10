// engine/footballplays.js -- play book for the Football mode (pure data, no browser APIs: runs in node).
//
// Coordinates inside a play are LOS-relative: [fwd, lat]
//   fwd = yards from the line of scrimmage in the OFFENSE's attack direction (offense: negative = backfield; defense: positive = its own side)
//   lat = yards from the ball's lateral spot; negative = toward the top of the screen, positive = toward the bottom
// Offense roles: QB RB WR1 WR2 C G   (receivers for the throw buttons: R1 = WR1 (A), R2 = WR2 (B), R3 = RB (C))
// Defense roles: S LB CB1 CB2 DL1 DL2 (the kid who plays QB on offense plays S on defense, RB -> LB, WR1 -> CB1, WR2 -> CB2, C -> DL1, G -> DL2)

export const OFF_ROLES = ['QB', 'RB', 'WR1', 'WR2', 'C', 'G'];
export const DEF_ROLES = ['S', 'LB', 'CB1', 'CB2', 'DL1', 'DL2'];

// call numbers sent through bits 8..15 of the input int
export const CALL_PUNT = 9, CALL_FG = 10, CALL_XP = 11;

const BASE_OFF = { QB: [-3.8, 0], RB: [-5.6, 2.6], WR1: [-0.7, -10.5], WR2: [-0.7, 10.5], C: [-0.7, -1.4], G: [-0.7, 1.4] };
const mk = (o) => ({ ...BASE_OFF, ...o });

export const OFF_PLAYS = [
  { call: 1, id: 'run_l', name: 'Run Left', kind: 'run', blurb: 'Handoff, bounce it outside left',
    pos: mk({ RB: [-6, 2.2] }),
    asg: { QB: { t: 'handoff' }, RB: { t: 'carry', pts: [[-2.5, -1], [1.5, -5.5], [8, -9], [20, -11]] }, WR1: { t: 'block' }, WR2: { t: 'block' }, C: { t: 'block' }, G: { t: 'block' } } },
  { call: 2, id: 'run_m', name: 'Run Middle', kind: 'run', blurb: 'Handoff, straight up the gut',
    pos: mk({ RB: [-6.5, 0] }),
    asg: { QB: { t: 'handoff' }, RB: { t: 'carry', pts: [[-3, 0], [2, 0.4], [9, 0], [20, 0]] }, WR1: { t: 'block' }, WR2: { t: 'block' }, C: { t: 'block' }, G: { t: 'block' } } },
  { call: 3, id: 'run_r', name: 'Run Right', kind: 'run', blurb: 'Handoff, bounce it outside right',
    pos: mk({ RB: [-6, -2.2] }),
    asg: { QB: { t: 'handoff' }, RB: { t: 'carry', pts: [[-2.5, 1], [1.5, 5.5], [8, 9], [20, 11]] }, WR1: { t: 'block' }, WR2: { t: 'block' }, C: { t: 'block' }, G: { t: 'block' } } },
  { call: 4, id: 'pass_s', name: 'Short Pass', kind: 'pass', blurb: 'Quick slant, out, and a flat check-down',
    pos: mk({}),
    asg: { QB: { t: 'drop', d: 4.2, rd: 26 }, WR1: { t: 'route', pts: [[3.5, -8.5], [6.5, -4.5], [9, -2]] }, WR2: { t: 'route', pts: [[5, 10.5], [5.2, 14], [7, 16]] }, RB: { t: 'route', pts: [[-4, 6], [0, 10.5], [3, 12]] }, C: { t: 'block' }, G: { t: 'block' } } },
  { call: 5, id: 'pass_m', name: 'Medium Pass', kind: 'pass', blurb: 'Curl, crossing route and a swing',
    pos: mk({}),
    asg: { QB: { t: 'drop', d: 5.2, rd: 42 }, WR1: { t: 'route', pts: [[9, -10.5], [7.6, -9.5]] }, WR2: { t: 'route', pts: [[6, 8], [9, 0], [11, -6]] }, RB: { t: 'route', pts: [[-4.5, 7], [-1, 11.5], [6, 13]] }, C: { t: 'block' }, G: { t: 'block' } } },
  { call: 6, id: 'pass_d', name: 'Deep Pass', kind: 'pass', blurb: 'Go route and a post, backs help block',
    pos: mk({}),
    asg: { QB: { t: 'drop', d: 6, rd: 64 }, WR1: { t: 'route', pts: [[11, -10.8], [26, -11], [40, -11]] }, WR2: { t: 'route', pts: [[11, 10.5], [20, 4], [32, 0]] }, RB: { t: 'route', pts: [[-3, 6], [2, 9], [7, 13]] }, C: { t: 'block' }, G: { t: 'block' } } },
  { call: 7, id: 'screen', name: 'Screen Pass', kind: 'pass', blurb: 'Let them rush, dump it to the back behind blockers',
    pos: mk({ RB: [-5.5, 2.6] }),
    asg: { QB: { t: 'drop', d: 5, rd: 44 }, RB: { t: 'route', pts: [[-5.5, 7.5], [-2.5, 11], [3, 13], [14, 14]] }, WR1: { t: 'route', pts: [[8, -10], [14, -10]] }, WR2: { t: 'block' }, C: { t: 'lead' }, G: { t: 'lead' } } },
  { call: 8, id: 'flea', name: 'Flea Flicker', kind: 'trick', blurb: 'Fake handoff, pitch it back, bomb it',
    pos: mk({ RB: [-6.5, 0.4] }),
    asg: { QB: { t: 'flea' }, RB: { t: 'carry', pts: [[-3, 0], [0.5, 0], [-2.5, 0]] }, WR1: { t: 'route', pts: [[10, -10.5], [24, -10.5], [40, -11]] }, WR2: { t: 'route', pts: [[10, 10.5], [20, 5], [34, 1]] }, C: { t: 'block' }, G: { t: 'block' } } },
];
export const PUNT_PLAY = { call: CALL_PUNT, id: 'punt', name: 'Punt', kind: 'punt', blurb: 'Kick it away' };
export const FG_PLAY = { call: CALL_FG, id: 'fg', name: 'Field Goal', kind: 'fg', blurb: 'Kick for three' };
export const XP_PLAY = { call: CALL_XP, id: 'xp', name: 'Extra Point', kind: 'xp', blurb: 'Kick for one' };

const BASE_DEF = { DL1: [1.2, -1.4], DL2: [1.2, 1.4], LB: [4.6, 0], CB1: [5.5, -10], CB2: [5.5, 10], S: [13, 0] };
const md = (o) => ({ ...BASE_DEF, ...o });
export const DEF_PLAYS = [
  { call: 1, id: 'blitz', name: 'Blitz', kind: 'blitz', blurb: 'Send the house at the QB, man on the receivers',
    pos: md({ LB: [3.4, 0], S: [10, 0] }),
    asg: { DL1: { t: 'rush' }, DL2: { t: 'rush' }, LB: { t: 'rush' }, CB1: { t: 'man', r: 0 }, CB2: { t: 'man', r: 1 }, S: { t: 'zone', f: 11, l: 0, r: 7 } } },
  { call: 2, id: 'man', name: 'Man', kind: 'man', blurb: 'Everybody covers a receiver',
    pos: md({}),
    asg: { DL1: { t: 'rush' }, DL2: { t: 'rush' }, LB: { t: 'man', r: 2 }, CB1: { t: 'man', r: 0 }, CB2: { t: 'man', r: 1 }, S: { t: 'zone', f: 13, l: 0, r: 8 } } },
  { call: 3, id: 'zone', name: 'Zone', kind: 'zone', blurb: 'Drop into zones, rally to the ball',
    pos: md({}),
    asg: { DL1: { t: 'rush' }, DL2: { t: 'rush' }, LB: { t: 'zone', f: 7, l: 0, r: 6.5 }, CB1: { t: 'zone', f: 6, l: -10, r: 7 }, CB2: { t: 'zone', f: 6, l: 10, r: 7 }, S: { t: 'zone', f: 14, l: 0, r: 8 } } },
  { call: 4, id: 'prevent', name: 'Prevent', kind: 'prevent', blurb: 'Deep zones, no big plays',
    pos: md({ LB: [7, 0], CB1: [11, -10], CB2: [11, 10], S: [18, 0] }),
    asg: { DL1: { t: 'rush' }, DL2: { t: 'contain' }, LB: { t: 'zone', f: 12, l: 0, r: 7 }, CB1: { t: 'zone', f: 17, l: -9, r: 8 }, CB2: { t: 'zone', f: 17, l: 9, r: 8 }, S: { t: 'zone', f: 24, l: 0, r: 9 } } },
  { call: 5, id: 'spy', name: 'QB Spy', kind: 'spy', blurb: 'One man shadows the QB, no scrambling',
    pos: md({ LB: [6, 0] }),
    asg: { DL1: { t: 'rush' }, DL2: { t: 'rush' }, LB: { t: 'spy' }, CB1: { t: 'man', r: 0 }, CB2: { t: 'man', r: 1 }, S: { t: 'zone', f: 12, l: 0, r: 8 } } },
];

export function offPlay(call) { return OFF_PLAYS.find(p => p.call === call) || null; }
export function defPlay(call) { return DEF_PLAYS.find(p => p.call === call) || null; }

/** the calls a human offense may make in this situation */
export function offChoices(down, conv) {
  if (conv) return [XP_PLAY, ...OFF_PLAYS];
  const l = [...OFF_PLAYS];
  if (down >= 4) l.push(PUNT_PLAY, FG_PLAY);
  return l;
}
