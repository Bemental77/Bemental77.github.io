'use strict';
// Backyard Football: RECORDS kept by the page (the real game keeps its own coach / season / record-book files in /saves; see bf-save.js).
// One entry per finished match, per profile (the profile that is active in the shared profile store, else "guest"), localStorage key bf.records.v1.
//   BFRecords.record({ id, mode:'online'|'cpu', opp, my, their })  -> { stats, entry, dup }   (idempotent by id)
//   BFRecords.stats(pid) / BFRecords.line(pid) ('W-L' of online games, what the lobby shows) / BFRecords.reset(pid)
//   BFRecords.setProfile({id,name})  -> the profile that records are kept for (bf.js reads it from the shared store)
// Result rules: my > their = win, my < their = loss, equal = tie. Points for / against and streaks are counted for every entry.
(function (root) {
  const KEY = 'bf.records.v1', MAX_HIST = 30, MAX_IDS = 300;
  let mem = null; const listeners = [];
  let cur = { id: 'guest', name: 'Guest' };
  const blank = () => ({ matches: 0, wins: 0, losses: 0, ties: 0, pf: 0, pa: 0, streak: 0, bestStreak: 0, bestMargin: 0, firstAt: 0, lastAt: 0, online: { m: 0, w: 0, l: 0, t: 0 }, cpu: { m: 0, w: 0, l: 0, t: 0 }, history: [] });
  const num = (v, d = 0) => Number.isFinite(Number(v)) ? Math.max(0, Math.min(1e6, Math.floor(Number(v)))) : d;
  function load() {
    if (mem) return mem;
    let d = null; try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    mem = d && typeof d === 'object' && d.profiles && typeof d.profiles === 'object' ? d : { v: 1, profiles: {}, ids: [] };
    if (!Array.isArray(mem.ids)) mem.ids = [];
    return mem;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); return true; } catch (e) { api.error = String(e); return false; } }
  function slot(pid) { const d = load(); let p = d.profiles[pid]; if (!p || typeof p !== 'object') p = d.profiles[pid] = { name: '', s: blank() }; if (!p.s) p.s = blank(); return p; }
  const emit = t => { for (const f of listeners) { try { f(t); } catch (e) {} } };
  const api = {
    error: null,
    on(fn) { listeners.push(fn); },
    setProfile(p) { cur = p && p.id ? { id: String(p.id).slice(0, 40), name: String(p.name || '').slice(0, 14) } : { id: 'guest', name: 'Guest' }; emit('profile'); },
    profile() { return cur; },
    stats(pid) { return JSON.parse(JSON.stringify(slot(pid || cur.id).s)); },
    line(pid) { const o = slot(pid || cur.id).s.online; return o.w + '-' + o.l; },
    record(e) {
      const d = load(), my = num(e.my, 0), their = num(e.their, 0), id = String(e.id || '').slice(0, 80);
      if (id && d.ids.includes(id)) return { dup: true, stats: api.stats() };
      const pid = e.profileId || cur.id, p = slot(pid); if (!p.name) p.name = (e.profileName || cur.name || '').slice(0, 14);
      const s = p.s, mode = e.mode === 'online' ? 'online' : 'cpu', res = my > their ? 'W' : my < their ? 'L' : 'T', now = e.t || Date.now();
      s.matches++; s.pf += my; s.pa += their; if (!s.firstAt) s.firstAt = now; s.lastAt = now;
      const m = s[mode]; m.m++;
      if (res === 'W') { s.wins++; m.w++; s.streak++; if (s.streak > s.bestStreak) s.bestStreak = s.streak; if (my - their > s.bestMargin) s.bestMargin = my - their; }
      else if (res === 'L') { s.losses++; m.l++; s.streak = 0; } else { s.ties++; m.t++; s.streak = 0; }
      const entry = { t: now, mode, opp: String(e.opp || '').slice(0, 14), my, their, res };
      s.history.unshift(entry); if (s.history.length > MAX_HIST) s.history.length = MAX_HIST;
      if (id) { d.ids.push(id); if (d.ids.length > MAX_IDS) d.ids.splice(0, d.ids.length - MAX_IDS); }
      save(); emit('record');
      return { dup: false, entry, stats: api.stats(pid), pid };
    },
    reset(pid) { const d = load(); delete d.profiles[pid || cur.id]; save(); emit('reset'); },
    all() { const d = load(); return Object.keys(d.profiles).map(k => ({ id: k, name: d.profiles[k].name })); },
    _blank: blank, KEY,
  };
  root.BFRecords = api;
})(window);
