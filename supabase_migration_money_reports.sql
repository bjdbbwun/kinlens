-- ---------------------------------------------------------------------------
-- Reports against a phone number or a bank account
--
-- The table stores the normalised value only: no name, no free text, and no
-- reporter identity. `reporter_key` is a salted hash used for one purpose, the
-- rate limit; it is never returned by any endpoint and never shown.
--
-- Nothing here says an account is a scammer. A row is one report, and the app
-- shows a count with dates.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.money_reports (
    id BIGSERIAL PRIMARY KEY,
    target_kind TEXT NOT NULL CHECK (target_kind IN ('phone', 'account')),
    target_value TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('asked_money', 'fake_seller', 'fake_buyer', 'fake_job', 'family_emergency', 'other')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reporter_key TEXT NOT NULL,
    disputed BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_money_reports_value ON public.money_reports (target_value, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_money_reports_reporter ON public.money_reports (reporter_key, created_at DESC);

ALTER TABLE public.money_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.money_reports FROM anon, authenticated;

-- One call returns the count, the dates and the reasons, so the API does not
-- have to read rows it will not show.
CREATE OR REPLACE FUNCTION public.money_report_summary(p_value TEXT)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'count', (SELECT count(*) FROM public.money_reports WHERE target_value = p_value),
    'first', (SELECT min(created_at) FROM public.money_reports WHERE target_value = p_value),
    'last',  (SELECT max(created_at) FROM public.money_reports WHERE target_value = p_value),
    'reasons', COALESCE((
      SELECT jsonb_object_agg(reason, c)
      FROM (SELECT reason, count(*) AS c FROM public.money_reports WHERE target_value = p_value GROUP BY reason) r
    ), '{}'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.money_report_summary(TEXT) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.money_report_summary(TEXT) TO service_role;

-- How many reports this reporter filed in the last day, for the rate limit.
CREATE OR REPLACE FUNCTION public.money_reports_recent(p_reporter TEXT, p_since TIMESTAMPTZ)
RETURNS INTEGER
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::int FROM public.money_reports WHERE reporter_key = p_reporter AND created_at >= p_since;
$$;

REVOKE ALL ON FUNCTION public.money_reports_recent(TEXT, TIMESTAMPTZ) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.money_reports_recent(TEXT, TIMESTAMPTZ) TO service_role;
