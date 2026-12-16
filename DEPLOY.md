# Deploying to Render

The app is one Node service: `server.ts` serves the built client from `dist/`
and the API on the same origin. `render.yaml` describes it, so Render can create
everything from the repo.

## Before the first deploy

1. **Run the database schema in Supabase**, in this order, in the SQL editor as
   the project owner:
   1. `supabase_migration.sql`
   2. `supabase_migration_addendum.sql`

   The app answers 403 on every scan until the signup trigger from the first file
   exists, and the family "add member" flow and the senior alerts need the second
   one.

2. **Collect the values** listed below. The two `VITE_` ones must be set before
   the first build: Vite inlines them into the browser bundle at build time, so
   setting them afterwards has no effect until the next build.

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
| `GEMINI_API_KEY` | Google's Gemini API key page for your account | **secret** |
| `GOOGLE_SAFE_BROWSING_API_KEY` | Google Cloud Console > APIs & Services > Credentials | **secret** |
| `CORS_ALLOWED_ORIGINS` | leave empty; the app is served from the same origin | not secret |
| `VITE_SUPABASE_URL` | same value as `SUPABASE_URL` | public (inlined in the bundle) |
| `VITE_SUPABASE_ANON_KEY` | Supabase > Project Settings > API > `anon` public key | public by design; RLS protects the data |

`NODE_ENV=production` is set in `render.yaml`; do not override it, or the server
starts Vite's dev middleware instead of serving the built app.

Never put the `service_role` key in a `VITE_` variable: anything with that prefix
ends up readable in the browser.

## Notes

- The port comes from `PORT`, which Render sets. Locally it defaults to 3000.
- The free plan spins the service down after inactivity, so the first request
  after a quiet period takes a few seconds. Raise the plan in `render.yaml` if
  that matters.
- The health check hits Supabase on every check, so a deploy with a wrong
  `SUPABASE_URL` or key fails at the health check instead of serving errors.
