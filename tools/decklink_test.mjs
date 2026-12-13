// node tools/decklink_test.mjs   - unit tests for mtg/decklink.js (mock fetch) + the real parser/analyser chain; LIVE=1 adds a curl-backed live fetch
import { createRequire } from 'module'; import fs from 'fs'; import { execFileSync } from 'child_process';
const require = createRequire(import.meta.url);
globalThis.window = undefined;
const I = require('../commander/deck-import.js');
const DL = require('../mtg/decklink.js');
const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/decklink/archidekt-29247487.json', import.meta.url)));
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const jinaEnv = (json, st = 200) => ({ code: 200, data: { content: JSON.stringify(json), httpStatus: st } });

ok(DL.parseUrl('https://archidekt.com/decks/29247487/savra_queen_of_the_golgari_aristocrats')?.id === '29247487', 'url with slug');
ok(DL.parseUrl('archidekt.com/decks/29247487')?.id === '29247487', 'url bare, no scheme');
ok(DL.parseUrl('https://www.archidekt.com/decks/29247487?x=1')?.id === '29247487', 'www + query');
ok(DL.parseUrl('https://archidekt.com/api/decks/29247487/')?.id === '29247487', 'api url');
ok(DL.parseUrl('https://archidekt.com/decks/abc') === null && DL.parseUrl('https://moxfield.com/decks/29247487') === null, 'non-deck urls rejected');

const r = DL.archidektToText(fx);
ok(r.commander.length === 1 && r.commander[0] === 'Savra, Queen of the Golgari', 'commander = Savra, not the 70 "COMMANDER"-named entries: ' + r.commander + ' (' + r.evidence.commanderBy + ')');
ok(r.commanderCount + r.mainCount === 100 && r.commanderCount === 1 && r.mainCount === 99, 'counts ' + r.commanderCount + '+' + r.mainCount);
const p = I.parse(r.text);
ok(p.commanderCount === 1 && p.mainCount === 99 && p.foundCommander, 'IronsmithDeckImport.parse: commander ' + p.commanderCount + ' main ' + p.mainCount);
ok(/^14 Forest$/m.test(p.main), '14 Forest quantity kept');
ok(!/\[|\(/.test(r.text), 'no set codes / brackets in the list');

const mk = (name, cats, q = 1) => ({ quantity: q, categories: cats, card: { oracleCard: { name } } });
const small = { name: 'Foo, Bar - Test', categories: [{ name: 'Commander', isPremier: true, includedInDeck: true }, { name: 'Maybeboard', isPremier: false, includedInDeck: false }, { name: 'Sideboard', isPremier: false, includedInDeck: true }],
  cards: [mk('Foo, Bar', ['Commander']), mk('Island', ['Land'], 10), mk('Maybe Card', ['Maybeboard']), mk('Side Card', ['Sideboard']), mk('Spell', ['Ramp'], 2)] };
const s = DL.archidektToText(small);
ok(s.mainCount === 12 && s.skipped.length === 2 && !/Maybe Card|Side Card/.test(s.text), 'Sideboard/Maybeboard excluded (' + s.skipped.map(x => x.name) + ')');
const noCat = { name: 'Foo, Bar - Test', categories: [], cards: [mk('Foo, Bar', []), mk('Island', [], 99)] };
ok(DL.archidektToText(noCat).commander[0] === 'Foo, Bar', 'fallback: name starts deck title');
ok(DL.archidektToText({ name: 'X', categories: [], cards: [mk('A', [])] }).commander.length === 0, 'no commander found -> none (not guessed)');

const net = () => { throw new TypeError('Failed to fetch'); };
const calls = [];
let g = await DL.fetchArchidekt('1', { proxy: '', fetch: async (u) => { calls.push(u); if (/r\.jina\.ai/.test(u)) return resp(200, jinaEnv(fx)); net(); } });
ok(g.route === 'jina' && g.attempts[0].route === 'direct' && g.attempts[0].ok === false, 'direct blocked -> jina used; ' + JSON.stringify(g.attempts));
g = await DL.fetchArchidekt('1', { proxy: 'https://relay.example/d?id={id}', fetch: async (u) => { calls.push(u); return resp(200, fx); } });
ok(g.route === 'proxy' && calls.at(-1) === 'https://relay.example/d?id=1', 'configured proxy tried first');
g = await DL.fetchArchidekt('1', { proxy: 'https://relay.example/d?id={id}', fetch: async (u) => { if (/relay/.test(u)) throw new TypeError('x'); if (/jina/.test(u)) return resp(200, jinaEnv(fx)); net(); } });
ok(g.route === 'jina' && g.attempts.length === 3, 'proxy down + direct blocked -> jina');
try { await DL.fetchArchidekt('1', { proxy: '', fetch: async (u) => /jina/.test(u) ? resp(200, jinaEnv({ error: 'Deck not found.' }, 404)) : net() }); ok(false, 'definitive 404'); }
catch (e) { ok(e.definitive && /no deck with that number/.test(e.message), '404 from Archidekt via jina -> definitive message: ' + e.message); }
try { await DL.fetchArchidekt('1', { proxy: '', fetch: async (u) => /jina/.test(u) ? resp(200, jinaEnv({ detail: 'x' }, 403)) : net() }); ok(false, 'private'); }
catch (e) { ok(/private/.test(e.message), '403 -> private message'); }
try { await DL.fetchArchidekt('1', { proxy: '', timeoutMs: 80, fetch: (u, i) => new Promise((_, rej) => { i.signal?.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))); }) }); ok(false, 'timeout'); }
catch (e) { ok(e.failed && /Archidekt directly: no answer in 0\.08 s/.test(e.message) && /r\.jina\.ai: no answer/.test(e.message) && /Export, then Copy/.test(e.message), 'all routes time out -> precise message: ' + e.message); }
try { await DL.fetchArchidekt('1', { proxy: '', fetch: async (u) => /jina/.test(u) ? resp(429, {}) : net() }); ok(false, '429'); }
catch (e) { ok(/rate limited/.test(e.message), '429 named'); }
try { await DL.fetchArchidekt('1', { proxy: '', fetch: async (u) => /jina/.test(u) ? resp(200, { data: { content: 'not json', httpStatus: 200 } }) : net() }); ok(false, 'garbage'); }
catch (e) { ok(/not the deck JSON/.test(e.message), 'garbage content named'); }

if (process.env.LIVE) {   // node fetch gets resets here (memory: use curl): a curl-backed fetch
  const cf = async (u, init = {}) => { const h = Object.entries(init.headers || {}).flatMap(([k, v]) => ['-H', k + ': ' + v]);
    const out = execFileSync('curl', ['-s', '-m', '25', '-w', '\n%{http_code}', '-H', 'Origin: https://caseybement.com', ...h, u], { maxBuffer: 1e8 }).toString(); const i = out.lastIndexOf('\n'); const st = +out.slice(i + 1), body = out.slice(0, i);
    return { ok: st < 300, status: st, json: async () => JSON.parse(body) }; };
  const browserLike = (u, i) => /^https:\/\/archidekt\.com\//.test(u) ? Promise.reject(new TypeError('Failed to fetch')) : cf(u, i);   // curl ignores CORS; a browser on another origin cannot read archidekt.com
  const live = await DL.fetchDeckText('https://archidekt.com/decks/29247487/savra_queen_of_the_golgari_aristocrats', { fetch: browserLike, proxy: '' });
  ok(live.route === 'jina' && live.commander[0] === 'Savra, Queen of the Golgari' && live.commanderCount + live.mainCount === 100, 'LIVE via curl: route ' + live.route + ', ' + live.title + ', cmd ' + live.commander + ', total ' + (live.commanderCount + live.mainCount));
  fs.writeFileSync(process.env.LIVE_OUT || 'savra.txt', live.text);
}
console.log(fail ? fail + ' FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
