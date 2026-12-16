# Database schema

`supabase_migration.sql` is the single source of truth for the database. It is
idempotent: run the whole file in the Supabase SQL editor, as the project
owner, and it creates what is missing and leaves what is already there alone.

Tables it creates:

| Table | Purpose |
| --- | --- |
| `profiles` | One row per auth user, created by the `handle_new_user` trigger on signup. Holds language, role and the guardian link. |
| `scan_history` | One row per scan, with the verdict, risk score, confidence and processing status the scan pipeline writes. |
| `scan_evidence` | The signals behind a verdict (Safe Browsing result, Gemini indicators). |
| `incident_cases` | Opened by `process_scan()` when a scan is flagged dangerous or suspicious. |
| `notifications` | What the user is told about an incident. |
| `family_alerts` | Guardian-facing alerts: critical threats, SOS, link established. |
| `blocked_senders` | Per-senior blocked phone numbers, emails and domains. |
| `enterprise_api_keys` | Enterprise API keys, stored as SHA-256 hashes only. Service role access only. |

The `family_links`, `security_alerts` and `reports` tables this file used to
describe were never created by the migration and no code reads them, so they
are gone rather than documented as if they existed.
