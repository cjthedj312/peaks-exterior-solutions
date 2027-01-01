# Peaks Exterior Solutions

Website, AI Quote Assistant, and lead-capture backend for **peakssolutions.company**, serving **Wolf Ranch, Powers Corridor, Research Pkwy, Briargate, and Cordera** in Colorado Springs, CO (`80924`, `80920`, `80921`, `80927`, `80908`).

- **Authorized Contact:** `(719) 619-8309` | `cj.the.dj3569@gmail.com`

## Architecture

- `public/` — Zero-build static site root (HTML5, CSS3, self-hosted WOFF2 fonts, vanilla ES2022 JS, 3D Front Range canvas, `robots.txt`, `sitemap.xml`, `llms.txt`)
- `functions/lib/pricing.js` — Shared ES2022 pricing catalog (`"Starting at"` pricing + verbatim disclaimer), territory classifier, qualification state machine, and request/photo validators
- `functions/api/` — Cloudflare Pages Functions (pure ES2022 + standard Web Fetch APIs):
  - `GET /api/health` — Boolean capability flags (no secrets exposed)
  - `POST /api/chat` — Multi-turn quote & qualification chatbot (`QUOTE_AGENT` DO delegation -> Gemini `generateContent` -> Workers AI `@cf/meta/llama-3.1-8b-instruct` -> deterministic `pricing.js` fallback)
  - `GET /api/streetview` — Same-origin server-side Street View proxy (never exposes `GOOGLE_MAPS_API_KEY`)
  - `POST /api/booking` — Validated booking submission with up to 3 area photos (`D1` -> `KV` -> `LEADS_WEBHOOK_URL` -> `unconfigured_fallback` email/copy handoff)
  - `POST /api/hiring` — Validated student/crew application (`D1` -> `KV` -> `LEADS_WEBHOOK_URL` -> `unconfigured_fallback` email/copy handoff)
- `workers/quote-agent/` — Installable Cloudflare Agents SDK Durable Object (`QuoteAgent extends Agent<Env, QuoteState>`) with SQLite message persistence, `@callable()` RPC (`chatTurn`, `getQuoteState`), and HTTP `POST /agents/quote-agent/:sessionId`
- `schema/d1-schema.sql` — Idempotent Cloudflare D1 schema (`bookings`, `hiring_applications`, `chat_leads`)
- `launch-assets/` — Print-ready flyers, door hangers, Wolf Ranch Facebook posts, and GBP/launch checklist (kept outside `public/` so they are not served on the website)
- `tests/` — Local verification suite (`python3 tests/run_all_checks.py`)

## Cloudflare Infrastructure & D1 Database (`peaks-leads`)

- **Cloudflare Account ID:** `9b3a9ccb60d3310a8971ebc7e76a7682`
- **Cloudflare Pages Project:** `peaks-exterior-solutions`
- **D1 Database:** `peaks-leads`
  - **Database ID (`database_id`):** `1fb01e9c-d86a-49dd-ae74-1ed8b36a18a3`
  - **Region:** `WNAM`
  - **Schema Status:** `schema/d1-schema.sql` applied (`bookings`, `hiring_applications`, `chat_leads` tables verified)

### Pages & Bindings Setup (After Pre-Deploy Review Approval)

1. **Set Pages Build Output Directory:**
   In Cloudflare Pages (`peaks-exterior-solutions` -> Settings -> Builds & deployments), set:
   - **Build command:** *(empty)*
   - **Build output directory (`destination_dir`):** `public`
   *(Ensures only `public/` is served publicly and `launch-assets/`, `tests/`, `workers/`, `schema/`, and `README.md` return `404`.)*
2. **Bind D1 Database to Pages:**
   In Pages -> Settings -> Functions -> D1 database bindings, add:
   - Variable name: `DB` -> D1 database: `peaks-leads` (`1fb01e9c-d86a-49dd-ae74-1ed8b36a18a3`)
   To re-apply or migrate schema via Wrangler CLI:
   ```bash
   wrangler d1 execute peaks-leads --remote --file=schema/d1-schema.sql
   ```
   *(If creating a fresh database in another environment: `wrangler d1 create peaks-leads`.)*
3. **Optional Pages Encrypted Secrets & Bindings:**
   - `GEMINI_API_KEY` — Enables multimodal Gemini quoting in `/api/chat`
   - `GOOGLE_MAPS_API_KEY` — Enables server-side Geocoding + `/api/streetview` proxy
   - `AI` — Workers AI binding for fallback LLM replies
   - `LEADS_KV` — Optional KV fallback if D1 is unbound
   - `LEADS_WEBHOOK_URL` — Optional webhook notification on new bookings/applications
4. **Optional `QuoteAgent` Durable Object Worker (`workers/quote-agent/`):**
   ```bash
   cd workers/quote-agent
   npm install
   npx wrangler types
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put GOOGLE_MAPS_API_KEY
   npx wrangler deploy
   ```
   Then bind `QUOTE_AGENT` (Service Binding -> `peaks-quote-agent`) in Cloudflare Pages Functions settings.

## Pre-Push / Pre-Deploy Approval Gate

Because `peaks-exterior-solutions` auto-deploys from `main`, **do not push to `main` or modify the live Pages deployment** until you have reviewed the local verification output, confirmed `destination_dir: "public"`, and approved publishing.

## Local Verification

```bash
python3 tests/run_all_checks.py
```
