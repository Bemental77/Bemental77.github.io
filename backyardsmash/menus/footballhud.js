// menus/footballhud.js -- play-call panel for the Football mode: tap-friendly cards with a tiny drawn diagram of every play.
//   const p = new CallPanel({ title, color, onPick(call) });   parent.append(p.el);
//   p.setChoices(list, side)      list = plays from engine/footballplays.js (offChoices(...) or DEF_PLAYS), side 'off' | 'def'; cheap to call every frame (redraws only on a change)
//   p.setState({ locked, picked, cursor, secs, head })      p.destroy()
import { OFF_PLAYS } from '../engine/footballplays.js';

const BASE_OFF_POS = OFF_PLAYS[3].pos;      // the plain formation (the Short Pass uses it unchanged)

const COL = { WR1: '#ff6b5b', WR2: '#5aa7ff', RB: '#ffd23f', QB: '#ffffff', C: '#cfd8d0', G: '#cfd8d0' };
const W = 76, H = 52, LOS_Y = 33, SY = 1.72, SX = 2.35;      // logical px; 1 yard of depth = SY px, 1 yard across = SX px

const px = (lat) => W / 2 + lat * SX;
const py = (fwd) => LOS_Y - fwd * SY;

function arrow(g, x0, y0, x1, y1, col, w = 1.6) {
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0), s = 3.6;
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - s * Math.cos(a - 0.5), y1 - s * Math.sin(a - 0.5)); g.lineTo(x1 - s * Math.cos(a + 0.5), y1 - s * Math.sin(a + 0.5)); g.closePath(); g.fill();
}
function path(g, pts, col, w = 1.6, dash) {
  g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash || []);
  g.beginPath(); pts.forEach((p, i) => { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); g.setLineDash([]);
  if (pts.length > 1) { const a = pts[pts.length - 2], b = pts[pts.length - 1]; arrow(g, a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55, b[0], b[1], col, w); }
}

/** draw one play into a canvas (it is sized for the device pixel ratio here) */
export function drawDiagram(canvas, play, side) {
  const dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#1f6a31'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffffff12'; for (let i = 0; i < 6; i++) g.fillRect(0, i * 10, W, 5);
  g.strokeStyle = '#4aa3ff'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, LOS_Y); g.lineTo(W, LOS_Y); g.stroke();
  const dot = (x, y, col, r = 3, ring) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); g.strokeStyle = ring || '#000a'; g.lineWidth = 1; g.stroke(); };
  if (!play || !play.pos) { // kicks
    g.fillStyle = '#fff'; g.font = '800 9px system-ui, sans-serif'; g.textAlign = 'center';
    const L = { punt: 'PUNT', fg: 'FIELD GOAL', xp: 'KICK IT' }[play && play.kind] || '?';
    g.strokeStyle = '#ffd23f'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(W / 2 - 9, 16); g.lineTo(W / 2 - 9, 8); g.moveTo(W / 2 + 9, 16); g.lineTo(W / 2 + 9, 8); g.moveTo(W / 2 - 9, 16); g.lineTo(W / 2 + 9, 16); g.moveTo(W / 2, 16); g.lineTo(W / 2, LOS_Y - 8); g.stroke();
    dot(W / 2, LOS_Y - 3, '#fff'); dot(W / 2, LOS_Y + 11, '#fff', 3); g.fillText(L, W / 2, 28);
    return;
  }
  if (side === 'def') {
    // light offense for context
    for (const k of ['QB', 'RB', 'WR1', 'WR2', 'C', 'G']) { const p = BASE_OFF_POS[k]; dot(px(p[1]), py(p[0]), '#ffffff55', 2.2, '#0006'); }
    for (const [role, a] of Object.entries(play.asg)) {
      const p = play.pos[role], x = px(p[1]), y = py(p[0]);
      if (a.t === 'zone') { g.fillStyle = '#ffd23f22'; g.strokeStyle = '#ffd23f99'; g.lineWidth = 1; g.beginPath(); g.ellipse(px(a.l), py(a.f), a.r * SX * 0.9, a.r * SY * 0.9, 0, 0, 6.3); g.fill(); g.stroke(); arrow(g, x, y, px(a.l), py(a.f) + 2, '#ffd23faa', 1.1); }
      else if (a.t === 'man') { const tg = ['WR1', 'WR2', 'RB'][a.r]; const q = BASE_OFF_POS[tg]; path(g, [[x, y], [px(q[1]), py(q[0] + 1.5)]], '#ff9f43', 1.4, [2, 2]); }
      else if (a.t === 'rush') arrow(g, x, y, px(play.pos.DL1 === play.pos[role] ? -1 : 1), py(-4), '#ff5a4a', 1.8);
      else if (a.t === 'spy') path(g, [[x, y], [W / 2, py(-1)]], '#c58bff', 1.5, [2, 2]);
      else if (a.t === 'contain') arrow(g, x, y, x + (p[1] >= 0 ? 7 : -7), py(-2), '#ff5a4a', 1.6);
    }
    for (const [role, p] of Object.entries(play.pos)) { const x = px(p[1]), y = py(p[0]); g.strokeStyle = '#ff8a7a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 2.6, y - 2.6); g.lineTo(x + 2.6, y + 2.6); g.moveTo(x + 2.6, y - 2.6); g.lineTo(x - 2.6, y + 2.6); g.stroke(); }
    return;
  }
  // offense
  for (const [role, a] of Object.entries(play.asg)) {
    const p = play.pos[role], x = px(p[1]), y = py(p[0]), col = COL[role] || '#fff';
    if (a.t === 'route' || a.t === 'carry') {
      const pts = [[x, y], ...a.pts.map(q => [px(q[1]), py(q[0])])];
      path(g, pts, a.t === 'carry' ? '#ffd23f' : col, a.t === 'carry' ? 2.2 : 1.7);
    } else if (a.t === 'drop') path(g, [[x, y], [x, y + a.d * SY * 0.7]], '#ffffffaa', 1.2, [2, 2]);
    else if (a.t === 'handoff') path(g, [[x, y], [px(play.pos.RB[1]), py(play.pos.RB[0]) - 1]], '#ffffffaa', 1.2, [2, 2]);
    else if (a.t === 'flea') path(g, [[x, y], [x, y + 5]], '#ffffffaa', 1.2, [2, 2]);
    else if (a.t === 'lead') path(g, [[x, y], [x + (p[1] >= 0 ? 7 : -7), py(1.5)]], '#cfd8d088', 1.3);
  }
  for (const [role, p] of Object.entries(play.pos)) dot(px(p[1]), py(p[0]), COL[role] || '#fff', role === 'QB' ? 3.2 : 2.8);
}

export class CallPanel {
  constructor({ title = '', color = '#ffd23f', onPick = null, compact = false } = {}) {
    this.onPick = onPick; this.key = ''; this.cards = []; this.list = []; this.state = {};
    const d = document;
    this.el = d.createElement('div'); this.el.className = 'fbh' + (compact ? ' compact' : '');
    this.head = d.createElement('div'); this.head.className = 'fbh-head';
    this.chip = d.createElement('i'); this.chip.style.background = color;
    this.ttl = d.createElement('b'); this.ttl.textContent = title;
    this.sub = d.createElement('span'); this.sub.className = 'fbh-sub';
    this.tim = d.createElement('em'); this.tim.className = 'fbh-t';
    this.head.append(this.chip, this.ttl, this.sub, this.tim);
    this.row = d.createElement('div'); this.row.className = 'fbh-row';
    this.el.append(this.head, this.row);
    this.row.addEventListener('contextmenu', e => e.preventDefault());
  }
  setTitle(t, color) { this.ttl.textContent = t; if (color) this.chip.style.background = color; }
  setChoices(list, side) {
    const key = side + ':' + list.map(p => p.id).join(',');
    if (key === this.key) return;
    this.key = key; this.list = list; this.row.replaceChildren(); this.cards = [];
    list.forEach((p, i) => {
      const c = document.createElement('div'); c.className = 'fbh-card'; c.dataset.i = i;
      const cv = document.createElement('canvas'); cv.className = 'fbh-dia';
      const n = document.createElement('div'); n.className = 'fbh-name'; n.textContent = p.name;
      const k = document.createElement('div'); k.className = 'fbh-key'; k.textContent = i === 9 ? '0' : String(i + 1);
      c.append(cv, n, k); c.title = p.blurb || p.name;
      c.addEventListener('pointerdown', e => { e.preventDefault(); if (this.state.locked || this.state.picked) return; if (this.onPick) this.onPick(p.call, i); });
      this.row.append(c); this.cards.push(c);
      drawDiagram(cv, p, side);
    });
    this.state = { ...this.state, _k: '' };
  }
  setState(s) {
    const st = { locked: !!s.locked, picked: s.picked || 0, cursor: s.cursor == null ? -1 : s.cursor, secs: s.secs == null ? '' : s.secs, head: s.head || '' };
    const sig = st.locked + '|' + st.picked + '|' + st.cursor + '|' + st.secs + '|' + st.head;
    if (sig === this.state._k) return;
    this.state = { ...st, _k: sig };
    this.el.classList.toggle('locked', st.locked || !!st.picked);
    this.sub.textContent = st.head; this.tim.textContent = st.secs === '' ? '' : st.secs + 's';
    this.cards.forEach((c, i) => {
      c.classList.toggle('cur', i === st.cursor && !st.locked && !st.picked);
      c.classList.toggle('pick', !!st.picked && this.list[i] && this.list[i].call === st.picked);
    });
  }
  destroy() { this.el.remove(); this.onPick = null; }
}
