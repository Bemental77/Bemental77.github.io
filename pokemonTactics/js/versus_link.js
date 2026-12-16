// pokemonTactics/js/versus_link.js -- the VERSUS address: /pokemonTactics/?room=CODE is a friend's invite link (join), ?room=CODE&host=1 is the
// host's own page after it opened the room (a reload resumes the match). Pure; boot.js reads it at start without loading the rest of VERSUS.

/** ?room=CODE[&host=1] -> { room, role: 'guest' | 'host' } | null (np= is taken too: the Arena's invite parameter). */
export function roomFromQuery(search) {
  const p = new URLSearchParams(String(search || ''));
  const r = p.get('room') || p.get('np');
  if (!r || !/^[A-Za-z0-9]{4,8}$/.test(r)) return null;
  return { room: r.toUpperCase(), role: p.get('host') === '1' ? 'host' : 'guest' };
}
