# Threat feeds, and the day this earns money

The blocklists Sussbury reads are free for a free product. They are not free for
a commercial one, and two of them say so in their terms:

- **OpenPhish** — free feed for personal and non-commercial use. Commercial use
  needs a licence from OpenPhish.
- **Phishing Army** — aggregated list; the upstream sources it builds on carry
  their own terms, and several restrict redistribution.
- **abuse.ch (URLhaus)** — free for non-commercial use; commercial use needs a
  paid subscription, and the API key must not be shared.

Nothing needs to change while Sussbury is free and does not sell the data. The
day it charges money, or resells the feed contents, the sources have to be
licensed or replaced. Recorded here so it is not discovered by a lawyer.

The code that reads them: `ingest.ts` (parsing), `app.ts`
(`/api/v1/internal/ingest`), and the `threat_sources` table, which carries the
`enabled` flag a source is switched off with.
