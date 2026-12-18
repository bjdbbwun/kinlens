-- ---------------------------------------------------------------------------
-- A failed feed pull has to reach a person.
--
-- Every attempt already writes a row to threat_feed_runs, which is where the
-- history lives. This table is the signal: one row per failure, with the error
-- the pull actually returned, read by the owner dashboard and by whoever is
-- watching the data. It is not a log; the log is threat_feed_runs.
--
-- Service role only.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.feed_alerts (
    id BIGSERIAL PRIMARY KEY,
    source TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    acknowledged_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_feed_alerts_recent ON public.feed_alerts (created_at DESC);

ALTER TABLE public.feed_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feed_alerts FROM anon, authenticated;
