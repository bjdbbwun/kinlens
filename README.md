# Sussbury

A link-safety app for families, in two parts: check a link and get a verdict
with the reasons behind it, and a family view showing who is linked to whom and
which alerts came in. That is the whole app on purpose: everything else that
used to sit next to it has been removed rather than left in as a demo.

Intended domain: **sussbury.com** (this project does not own it yet).

## Status

- The scan pipeline works end to end with no API key and no model: public
  phishing blocklists, the domain's registration date, the redirect chain, TLS
  and what the page asks for, merged into a verdict and stored in Supabase.
- The database migration matches the code and can be applied from scratch or
  re-run on an existing project.
- The app has four tabs: check a link, history, family, settings. Everything a
  user sees is either measured or clearly labelled as a simulation.

## Quick start

Requirements: Node.js 20 or newer and a Supabase project. The scan needs no
third-party key.

```bash
npm install
cp .env.example .env      # then fill in the values
npm run dev               # http://localhost:3000
```

Apply the database schema once, in the Supabase SQL editor, as the project
owner:

```bash
# paste each file in this order; every one is safe to re-run
supabase_migration.sql
supabase_migration_addendum.sql
supabase_migration_threat_ingest.sql
supabase_migration_threat_ingest_rpc.sql
supabase_migration_threat_sources_permitted.sql
supabase_migration_feed_licences.sql
supabase_migration_blocklists.sql
supabase_migration_feed_alerts.sql
supabase_migration_scan_source.sql
supabase_migration_verdict_unknown.sql
supabase_migration_money_reports.sql
supabase_migration_public_reports.sql
supabase_migration_owner_dashboard.sql
supabase_migration_family_invites.sql
supabase_migration_schema_gaps.sql
supabase_migration_security_hardening.sql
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
| `URLHAUS_AUTH_KEY` | server | Optional. Adds abuse.ch URLhaus to the blocklists; the keyless feeds run without it. |
| `SUPABASE_URL` | server | Project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | server | Bypasses RLS. Never expose it to the browser. |
| `MONEY_REPORT_PEPPER` | server | Salt for hashed reporter keys. Required: the money routes answer 503 without it. |
| `SYSTEM_SCAN_SECRET` | server | Marks a scan as the system's own. The service role key is not accepted for this. |
| `PUBLIC_ORIGIN` | server | Canonical origin for links and the sitemap, so they do not follow the request host. |
| `CRON_SECRET` | server | What the feed crons present. |
| `OWNER_EMAILS` | server | Comma-separated allowlist for the owner dashboard. Empty means nobody. |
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

The limits in this repo (120 requests/minute across `/api`) are counted in a
`Map` in process memory. On a Node host
that is a real limit, per process. On Vercel it is not: each serverless instance
has its own memory, cold starts wipe it, and concurrent instances do not share
it. What survives is a limit per warm instance, which slows a single careless
client but will not stop a determined one.

The honest fix is a shared counter, not a bigger in-memory one. Options, in
order of effort: Vercel's own firewall rate limiting on the project, an Upstash
Redis counter with `@upstash/ratelimit` wrapped around the same middleware, or a
row in Supabase incremented per request. Until one of those is in place, treat
the limits as a speed bump.

## Architecture

```
app.ts                 The API as an Express app (createApiApp): auth, scan
                       pipeline, RDAP domain age
signals.ts             The scan's checks: blocklist feeds, typosquatting,
                       redirects, TLS, page content, and the verdict rule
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
src/lib/reasons.ts     Turns signal codes into one sentence per language
supabase_migration*.sql   Schema, then one file per later change: blocklists,
                       money reports, public reports, security hardening.
                       Apply them in filename order; all are safe to re-run.
```

Stack: TypeScript, React 19, Vite 6, Tailwind 4, Express 4, Supabase
(Postgres + Auth). Six UI languages including RTL Arabic.

### How the scan pipeline works

`POST /api/v1/scans/analyze` with a Supabase access token:

1. The bearer token is verified with Supabase, and the caller's `profiles` row
   is required (the signup trigger creates it).
2. The URL is validated (http/https only, no localhost, no embedded
   credentials, 2000 character ceiling).
3. A `scan_history` row is written with `processing_status = queued`, then
   flipped to `processing`.
4. The checks run in parallel, each with a timeout: the blocklist feeds
   (OpenPhish, Phishing Army, Spam404, plus URLhaus when `URLHAUS_AUTH_KEY` is
   set), typosquatting against a brand list, the RDAP registration date, then
   the page itself for its redirect chain, TLS, password or card fields and any
   cross-origin form.
5. A feed that fails is listed in `sourcesFailed` and the scan says so; it is
   never counted as clean. A page that cannot be opened is reported as
   unchecked, not as safe.
6. The verdict is one rule over the signals that ran: any high-severity signal
   makes it `dangerous`, a medium one makes it `suspicious`, otherwise `safe`.
   The risk score is the same merge, 0 to 100.
7. Evidence rows are written to `scan_evidence` with one row per signal code,
   and `scan_history` is updated to `completed`.
8. `process_scan()` opens an `incident_cases` row and a `notifications` row for
   flagged scans.
9. The response carries the verdict, the risk score, the signal list with its
   codes and parameters, which feeds answered, and the incident/notification
   ids. The app renders one localized sentence per code.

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
Rate limits are per IP: 120 requests/minute across `/api`.

The Gemini proxy, the Safe Browsing lookup and the enterprise API routes are
gone. The first two existed only to reach Google; the enterprise routes were
never called by the app and every one of them answered with a Gemini call, so
they went with the client. The `enterprise_api_keys` table stays in the
migration untouched. If the enterprise API comes back, it should sit on the
signal layer in `signals.ts` rather than on a model.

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
- The guardian report is assembled from the recorded alerts only, in the app,
  with no model in the path.
- The one simulation left is the "simulate a scam message" button in the family
  view, and it is labelled as a simulation.

The fabricated surfaces this app used to ship (a live threat feed built from
templates, seeded campaigns, fixed trend numbers, a hash-derived domain age)
are gone.

## Known gaps

- `src/fastScan.ts` is not called from the UI yet: the server pipeline is what
  runs. The heuristics are kept for the browser-side pre-check described in
  `ROADMAP.md`.
- The blocklists are fetched on first use and cached for an hour. A feed that
  is down makes the scan say so; it does not make the link look clean.
- `src/lib/reasons.ts` covers every signal code the server emits. A code with no
  sentence is dropped from the list rather than shown raw, so a new code needs a
  line there.
- No automated tests yet. See `ROADMAP.md`.
