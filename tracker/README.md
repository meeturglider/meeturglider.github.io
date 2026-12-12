# hari-tracker

Also serves as the proxy for Dory's AI answers (`POST /chat`), so the Groq API
key lives only in the worker and never reaches the browser.

Anonymous visit tracker + guestbook notes for `hari.is-a.dev`, deployed as a
Cloudflare Worker. The site pings `POST /hit` on load (with a `vid` first-party
cookie for returning-visitor detection); Dory's "✎ Leave a note" sends
`POST /note`. Both endpoints resolve IP → **city/country** server-side via
Cloudflare's free `request.cf` enrichment — no external geo API, no raw IPs kept
(only a truncated SHA-256 hash).

## One-time deploy (you, once)

Requires Node 18+ and a free Cloudflare account.

```bash
cd tracker
npm install

# 1. Log in
npx wrangler login

# 2. Create the KV namespace and copy its "id" into wrangler.toml
npx wrangler kv namespace create HITS

# 3. Protect the /admin dashboard - choose any long random string
npx wrangler secret put ADMIN_KEY

# 4. Groq key for Dory's /chat proxy
npx wrangler secret put GROQ_API_KEY

# 5. Ship it
npm run deploy
```

The deploy prints a worker URL like `https://hari-tracker.<account>.workers.dev`.

## Wire the site to it (done)

`js/tracker.js` already points at the live worker:

```js
const TRACKER_ENDPOINT = "https://hari-tracker.pnharisankar.workers.dev";
```

The tracker source is excluded from the GitHub Pages publish automatically.

> Note: the end-to-end checks left a few `smoke`/`final-check` test entries and
> a "Smoke Test" note on the day they were run — identify them by their names.

## Viewing visits

Bookmark:

```
https://hari-tracker.<account>.workers.dev/admin?key=<your ADMIN_KEY>
```

Groups visits by day and by city/country, lists referrers, flags returning
visitors, and shows the guestbook notes.

## Local dev

```bash
cd tracker
npx wrangler dev
```

Then POST test hits (sendBeacon-style, no Origin check needed from curl):

```bash
curl -X POST http://localhost:8787/hit -H "Content-Type: application/json" \
  -d '{"vid":"test-123","page":"/","referrer":"https://example.com"}'
curl -X POST http://localhost:8787/note -H "Content-Type: application/json" \
  -d '{"vid":"test-123","name":"Ada","company":"ACME","note":"Great site!"}'
curl "http://localhost:8787/admin?key=devkey"   # set ADMIN_KEY via .dev.vars for local
```

For local runs, create `tracker/.dev.vars` (git-ignored) with:
`ADMIN_KEY=devkey`

## Endpoints

| Method | Path    | Purpose                                          |
|--------|---------|--------------------------------------------------|
| POST   | `/hit`  | Record a visit (vid, referrer, page, tz)         |
| POST   | `/note` | Guestbook note (vid, name?, company?, note)       |
| POST   | `/chat` | Dory answer: `{question, ids}` → `{answer}`. Rate-limited per IP |
| GET    | `/admin` | Password-protected dashboard (`?key=ADMIN_KEY`) |

## Dory chat proxy

The browser does the retrieval and sends only the question (max 280 chars)
and the ids of up to 4 matching passages. The worker looks the ids up in the
site's published `data/dory-knowledge.json` (edge-cached for 10 minutes),
adds its own system prompt, and calls Groq. Requests with unknown ids are
rejected, so the endpoint cannot be used as a general-purpose LLM. The
`CHAT_LIMITER` binding in `wrangler.toml` caps each IP at 6 requests per
minute. Any failure makes Dory fall back to showing the passages verbatim.

For local testing, add `GROQ_API_KEY=...` to `.dev.vars`, optionally set
`KNOWLEDGE_URL` to a locally served copy of the knowledge file, then in the
browser console on the local site:
`localStorage.setItem("doryEndpoint", "http://localhost:8787/chat")`.

CORS is allowed only for `https://hari.is-a.dev` (plus localhost for testing);
`/admin` is not CORS-enabled.