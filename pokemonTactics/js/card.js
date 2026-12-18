// pokemonTactics/js/card.js -- THE TRAINER CARD (RULES.md "The trainer card"): the games' card, the player's NAME, MONEY, POKeDEX, TIME, the
// story and the record, the trainer's picture, and the zone's eight Gym badges in its ROM pictures, each shown once its leader's stage is won.
//
//   CARD_GEOM                       the layout (240x160)
//   cardView(ctx) -> view           ctx = { name, money, caught, seen, time, story, record, badges: [8 bool], front, look, zone, kind }
//   cardPress(action) -> { close }  A, B, START, SELECT close it (the games' card closes on A / B)
// Pure ES module: no DOM, no clock, no storage.

import { word } from './words.js';

export const CARD_GEOM = Object.freeze({
  card: Object.freeze({ x: 10, y: 10, w: 220, h: 140 }),
  head: Object.freeze({ x: 14, y: 9 }),
  rows: Object.freeze({ x: 16, y: 30, pitch: 14, w: 132 }),
  pic: Object.freeze({ x: 160, y: 28, w: 64, h: 64 }),
  badges: Object.freeze({ x: 24, y: 120, step: 24, label: { x: 16, y: 104 } }),
});

export function cardView(ctx) {
  const b = (ctx.badges || []).slice(0, 8);
  while (b.length < 8) b.push(false);
  const have = b.filter(Boolean).length;
  return {
    title: word('card'),
    name: String(ctx.name || ''),
    rows: [ctx.money || '', word('cardDex', { n: ctx.caught | 0 }), ctx.time || '', ctx.story || '', ctx.record || ''].filter((s) => s),
    badgeLine: word('badgeCount', { n: have }),
    badges: b.map((on, i) => ({ i, on: !!on, x: CARD_GEOM.badges.x + i * CARD_GEOM.badges.step, y: CARD_GEOM.badges.y })),
    front: ctx.front == null ? null : ctx.front,
    look: ctx.look || null,
    kind: ctx.kind || 'sg',
    keys: word('cardKeys'),
    geom: CARD_GEOM,
    hits: [{ close: true, x: 0, y: 0, w: 240, h: 160 }],
  };
}

export function cardPress(action) {
  return { close: action === 'a' || action === 'b' || action === 'start' || action === 'select' };
}
