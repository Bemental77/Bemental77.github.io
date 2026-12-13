// NOT DEPLOYED. Cloudflare Worker: GET https://<worker>/?id=29247487 -> the Archidekt deck JSON with a CORS header for caseybement.com.
// Deploy steps: mtg/decklink-worker/README.md. Nothing in the site calls this until DECKLINK_PROXY is set.
const ALLOWED = ['https://caseybement.com', 'https://www.caseybement.com'];
export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    const cors = { 'access-control-allow-origin': ALLOWED.includes(origin) ? origin : ALLOWED[0], vary: 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET', 'access-control-max-age': '86400' } });
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!/^\d{1,12}$/.test(id)) return new Response(JSON.stringify({ error: 'id must be digits' }), { status: 400, headers: { ...cors, 'content-type': 'application/json' } });
    const r = await fetch('https://archidekt.com/api/decks/' + id + '/', { headers: { accept: 'application/json' }, cf: { cacheTtl: 300, cacheEverything: true } });
    return new Response(r.body, { status: r.status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
  },
};
