# Deploying

Two options. **Vercel** needs no payment card and can be done entirely from a
phone; **Render** (or any Node host) runs the Express server as a long-lived
process. The environment variables are the same for both.

---

# Vercel (free, no card)

## Before the first deploy

1. **Run the database schema in Supabase**, in this order, in the SQL editor as
   the project owner:
   1. `supabase_migration.sql`
   2. `supabase_migration_addendum.sql`

   Every scan answers 403 until the signup trigger from the first file exists,
   and the family "add member" flow and the senior alerts need the second one.

2. **Have the values ready** (table below). The two `VITE_` ones must be set
   before the first build, because Vite inlines them into the browser bundle.

## From a phone

1. Open `vercel.com/new` in the browser, sign in with GitHub (this creates the
   free Hobby account; no card is asked for).
2. Choose the `sussbury` repository and tap **Import**.
3. Vercel reads `vercel.json` itself: build command `npm run build:client`,
   output `dist`. Leave the framework preset as it is.
4. Open **Environment Variables** and add four. Paste each one and tap **Add**;
   set all of them for Production (and Preview, if you like):
   - `SUPABASE_URL`: the Supabase Project URL.
   - `VITE_SUPABASE_URL`: the same Project URL again.
   - `VITE_SUPABASE_ANON_KEY`: the public `anon` key.
   - `SUPABASE_SERVICE_ROLE_KEY`: the `service_role` secret.

   `CORS_ALLOWED_ORIGINS` is optional: leave it out when the app is served from
   its own domain, which is the normal case.
5. Tap **Deploy**. The first build takes a minute or two.
6. When it finishes, open the deployment URL and add
   `/api/v1/system/supabase-health` to the end. It should return
   `{"success":true,"status":"connected"}`. If it returns `not_configured`, one
   of the Supabase variables is missing.

Any later push to `main` redeploys automatically.

## What runs where

- `api/index.ts` is the only function. Every `/api/*` request is handed to the
  same Express app the local server uses, so paths, auth and behaviour are
  identical. Two things make that work and both are easy to lose: `vercel.json`
  rewrites `/api/(.*)` to the function before the `index.html` fallback, and the
  function's relative imports carry the `.js` extension, because it runs as ESM.
  Without the rewrite every API path returns the app's HTML; without the
  extension every call fails with `FUNCTION_INVOCATION_FAILED`.
- Everything else is the static Vite build in `dist/`, with a rewrite that sends
  unknown paths to `index.html`.
- Rate limits are per serverless instance and do not survive a cold start; the
  README says exactly what that means and what the real fix is.

---

# Render (or any Node host)

The app is one Node service: `server.ts` serves the built client from `dist/`
and the API on the same origin. `render.yaml` describes it, so Render can create
everything from the repo.

## Create the service

1. In Render: **New > Blueprint**, pick the `sussbury` repository. Render reads
   `render.yaml` and asks for the variables marked `sync: false`.
2. Paste the values below.
3. Apply. The first build runs `npm ci && npm run build`, then `npm start`.
4. When it goes live, open the URL and check `/api/v1/system/supabase-health`
   returns `{"success":true,"status":"connected"}`.

Any later push to `main` redeploys automatically.

## Environment variables to paste

| Variable | Where it comes from | Public? |
| --- | --- | --- |
| `SUPABASE_URL` | Supabase > Project Settings > API > Project URL | server-side only |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase > Project Settings > API > `service_role` secret | **secret** |
| `CORS_ALLOWED_ORIGINS` | optional; omit it when the app is served from the same origin | not secret |
| `VITE_SUPABASE_URL` | same value as `SUPABASE_URL` | public (inlined in the bundle) |
| `VITE_SUPABASE_ANON_KEY` | Supabase > Project Settings > API > `anon` public key | public by design; RLS protects the data |

`NODE_ENV=production` is set in `render.yaml`; do not override it, or the server
starts Vite's dev middleware instead of serving the built app.

Never put the `service_role` key in a `VITE_` variable: anything with that prefix
ends up readable in the browser.

## Notes

- The link scan needs no API key. It checks public phishing blocklists
  (OpenPhish, Phishing Army, Spam404), the domain's RDAP registration date, the
  redirect chain, TLS, and what the page asks for. To add abuse.ch URLhaus, set
  `URLHAUS_AUTH_KEY` as an extra environment variable in the dashboard; without
  it the keyless feeds still run.

- The port comes from `PORT`, which Render sets. Locally it defaults to 3000.
- The free plan spins the service down after inactivity, so the first request
  after a quiet period takes a few seconds. Raise the plan in `render.yaml` if
  that matters.
- The health check hits Supabase on every check, so a deploy with a wrong
  `SUPABASE_URL` or key fails at the health check instead of serving errors.
