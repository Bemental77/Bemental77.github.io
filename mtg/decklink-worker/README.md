# decklink relay (NOT DEPLOYED)

Only needed if the public reader route (r.jina.ai, 20 requests/minute per visitor, no account) stops being good enough.
Archidekt's API answers `access-control-allow-origin: http://localhost:3000` only, so a page on caseybement.com cannot read it directly.

1. Cloudflare dashboard -> Workers -> Create -> paste `worker.js` -> Deploy (free plan is enough; 100k requests/day). Or `npx wrangler deploy worker.js --name decklink --compatibility-date 2026-12-01`.
2. In `magic.html`, before the `/mtg/decklink.js` script tag, add `<script>window.DECKLINK_PROXY='https://decklink.<you>.workers.dev/?id={id}'</script>`.
   (For a quick test without editing: in the browser console `localStorage['decklink.proxy']='https://.../?id={id}'`.)
3. `mtg/decklink.js` then tries that relay first and falls back to the other routes.

Nothing here has been deployed or tested against a live Worker; it was only written.
