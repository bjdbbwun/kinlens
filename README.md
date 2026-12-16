# Sussbury

A link-safety app for families, in two parts: check a link and get a verdict
with the reasons behind it, and a family view showing who is linked to whom and
which alerts came in. That is the whole app on purpose: everything else that
used to sit next to it has been removed rather than left in as a demo.

Intended domain: **sussbury.com** (this project does not own it yet).

## Status

- The scan pipeline works end to end: Google Safe Browsing, Gemini analysis,
  a merged verdict, and the result stored in Supabase.
- The database migration matches the code and can be applied from scratch or
  re-run on an existing project.
- The app has four tabs: check a link, history, family, settings. Everything a
  user sees is either measured or clearly labelled as a simulation.

## Quick start

Requirements: Node.js 20 or newer, a Supabase project, a Gemini API key and a
Google Safe Browsing API key.

```bash
npm install
cp .env.example .env      # then fill in the values
npm run dev               # http://localhost:3000
```

Apply the database schema once, in the Supabase SQL editor, as the project
owner:

```bash
# paste the whole file, it is safe to re-run
supabase_migration.sql
```

Production build:

```bash
npm run build             # vite build + esbuild bundle of server.ts into dist/
npm start                 # serves dist/ and the API on port 3000
npm run lint              # tsc --noEmit
```

## Environment variables

| Variable | Used by | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | server | Powers scan analysis and the AI proxy routes. |
| `GOOGLE_SAFE_BROWSING_API_KEY` | server | Reputation lookup for scanned URLs. |
| `SUPABASE_URL` | server | Project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | server | Bypasses RLS. Never expose it to the browser. |
| `CORS_ALLOWED_ORIGINS` | server | Comma-separated origins allowed to call the API cross-origin. Empty is correct when the app is served from the same origin. |
| `VITE_SUPABASE_URL` | client | Inlined into the bundle. Public value. |
| `VITE_SUPABASE_ANON_KEY` | client | Inlined into the bundle. The public anon key, never the service role key. |

The client refuses to start when the two `VITE_` variables are missing, rather
than falling back to a hardcoded project.

## Deploying

Two targets, both from this repo:

- **Vercel (free, no card).** The client is a static build and the API runs as a
  serverless function: `api/index.ts` hands every `/api/*` request to the same
  Express app the local server uses, built by `createApiApp()` in `app.ts`.
  `vercel.json` sets the build command, the output directory and the SPA
  rewrite. Step by step, from a phone: `DEPLOY.md`.
- **A Node host (Render, Railway, Fly, a container).** `npm run build && npm start`
  runs `server.ts`, which serves the built client and the API on one port, with
  the port read from `PORT`. `render.yaml` describes it.

### Rate limiting, and what it does not do on Vercel

The limits in this repo (120 requests/minute across `/api`, 20 on the AI proxy,
5 on keygen, 30 on the Safe Browsing lookup, plus the per-key limit for
enterprise callers) are counted in a `Map` in process memory. On a Node host
that is a real limit, per process. On Vercel it is not: each serverless instance
has its own memory, cold starts wipe it, and concurrent instances do not share
it. What survives is a limit per warm instance, which slows a single careless
client but will not stop a determined one.

The honest fix is a shared counter, not a bigger in-memory one. Options, in
order of effort: Vercel's own firewall rate limiting on the project, an Upstash
Redis counter with `@upstash/ratelimit` wrapped around the same middleware, or a
row in Supabase incremented per request. Until one of those is in place, treat
the limits as a speed bump and keep the paid keys (Gemini, Safe Browsing) on
budgets you are willing to lose.

## Architecture

```
app.ts                 The API as an Express app (createApiApp): auth, scan
                       pipeline, AI proxy, enterprise API, RDAP domain age
server.ts              Local/Node entry: mounts that app, serves the client
api/index.ts           Vercel function: runs the same app for /api/*
src/App.tsx            App shell: the link checker, history and the tab frame
src/components/        FamilyShield, settings, notifications, auth pages,
                       history chart
src/fastScan.ts        Layer 1/2 heuristics: TLD, typosquatting, URL shape.
                       Kept as a library for the browser-side pre-check in
                       ROADMAP stage 1; the UI does not call it yet.
src/lib/supabase.ts    Supabase client (env driven, no hardcoded credentials)
src/lib/api.ts         Adds the signed-in user's token to API calls
supabase_migration.sql Database schema, RLS policies, triggers, RPCs
```

Stack: TypeScript, React 19, Vite 6, Tailwind 4, Express 4, Supabase
(Postgres + Auth), `@google/genai`. Six UI languages including RTL Arabic.

### How the scan pipeline works

`POST /api/v1/scans/analyze` with a Supabase access token:

1. The bearer token is verified with Supabase, and the caller's `profiles` row
   is required (the signup trigger creates it).
2. The URL is validated (http/https only, no localhost, no embedded
   credentials, 2000 character ceiling).
3. A `scan_history` row is written with `processing_status = queued`, then
   flipped to `processing`.
4. Google Safe Browsing is queried independently. A failure is recorded as a
   failure, never as "clean".
5. Gemini analyses the URL against a JSON schema, with exponential backoff.
6. If neither signal produced a usable answer the scan is marked `failed` with
   the reason, and the API answers 503.
7. Otherwise the evidence rows are written to `scan_evidence`, the verdict is
   merged (Safe Browsing wins on a positive match; a Gemini "safe" is demoted
   to "suspicious" when reputation lookup failed), and `scan_history` is
   updated to `completed`.
8. `process_scan()` opens an `incident_cases` row and a `notifications` row for
   flagged scans.
9. The response carries the verdict, the risk score, the explanation and the
   incident/notification ids.

Domain registration age is measured separately: `GET /api/v1/domain-age`
resolves the domain through RDAP with a 3.5 s timeout and caches hits for a day
and misses for an hour. When the registry cannot be reached the answer is
`status: "unknown"`; no age is invented and nothing is scored.

### API surface

| Route | Auth | Notes |
| --- | --- | --- |
| `GET /api/v1/system/supabase-health` | none | Connectivity probe. |
| `POST /api/v1/scans/analyze` | Supabase user | The scan pipeline. |
| `GET /api/v1/domain-age` | none (rate limited) | RDAP registration age. |
| `POST /api/v1/safe-browsing/check` | none (rate limited) | Single reputation lookup. |
| `POST /api/query-gemini`, `POST /api/v1/gemini/generateContent` | Supabase user | AI proxy. Model allowlist and payload ceiling. |
| `POST /api/v1/wolf/upgrade-analysis` | Supabase user | Scam text analysis. |
| `POST /api/v1/enterprise/keygen` | Supabase user | Provisions a key for the caller. `Unlimited` is admin-only. No longer called by the app. |
| `GET /api/v1/enterprise/stats` | Supabase user | The caller's own keys, no other customer's data. |
| `POST /api/v1/enterprise/check-url`, `check-email`, `check-domain`, `submit-threat` | Enterprise API key | Sliding-window rate limit per key. No longer called by the app. |
| `GET /api/v1/enterprise/threat-intel` | Enterprise API key | Indicators submitted by partners. No longer called by the app. |

The enterprise routes and the `enterprise_api_keys` table are still here and
still authenticated and rate limited, but the app no longer uses them. They can
be deleted in a later pass, together with the table, once nothing else needs
them.

Rate limits are per IP: 120 requests/minute across `/api`, 20/minute on the AI
proxy, 5/minute on keygen, 30/minute on the Safe Browsing lookup. Enterprise
keys get their own per-key limit.

### Security notes

- Row level security is on for every table. Users read their own rows; a
  guardian reads the rows of seniors linked to them.
- Enterprise keys are stored as SHA-256 hashes. The plaintext key is returned
  once, at creation, and never again.
- CORS is an allowlist read from `CORS_ALLOWED_ORIGINS`. There is no wildcard.
- No secret is committed. `.env` is git-ignored and `.env.example` holds names
  only.

## What is real

Everything the app shows is measured or clearly marked:

- The verdict, risk score, reasons and next steps come from the scan pipeline.
- The history tab reads `scan_history` rows; the chart is built from those rows.
- The family tab reads the profiles linked to the signed-in guardian and the
  `family_alerts` rows recorded for them. Nobody is seeded: an empty circle
  shows an empty state.
- The guardian report is generated from the recorded alerts only, and says so
  when it cannot be generated.
- The one simulation left is the "simulate a scam message" button in the family
  view, and it is labelled as a simulation.

The fabricated surfaces this app used to ship (a live threat feed built from
templates, seeded campaigns, fixed trend numbers, a hash-derived domain age)
are gone.

## Known gaps

- `src/fastScan.ts` is not called from the UI yet: the server pipeline is what
  runs. The heuristics are kept for the browser-side pre-check described in
  `ROADMAP.md`.
- The enterprise API has no client: it is server-only until it is either
  removed or given a real customer.
- Enterprise key request counters live in process memory and reset on restart.
  Move them into `enterprise_api_keys` before running more than one instance.
- `submittedThreats` (partner-submitted indicators) is also in memory only.
- No automated tests yet. See `ROADMAP.md`.
