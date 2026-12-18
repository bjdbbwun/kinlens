-- ---------------------------------------------------------------------------
-- Aggregates for the owner dashboard.
--
-- One call returns everything the screen draws, already grouped: the caller
-- never reads rows. Every series is dense over the range (a day with no scans
-- returns a zero, so the chart has a real baseline), and the brand list comes
-- from the signals actually recorded against each scan.
--
-- Service role only: the API checks the owner before calling it.
-- Safe to re-run.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.dashboard_owner(p_days INT DEFAULT 14)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH span AS (
    SELECT (CURRENT_DATE - (GREATEST(LEAST(p_days, 90), 1) - 1))::date AS start_day
  ),
  daily AS (
    SELECT d::date AS day,
           count(s.id) FILTER (WHERE s.verdict = 'dangerous') AS dangerous,
           count(s.id) FILTER (WHERE s.verdict = 'suspicious') AS suspicious,
           count(s.id) FILTER (WHERE s.verdict = 'safe') AS safe,
           count(s.id) FILTER (WHERE s.verdict = 'unknown') AS unknown
    FROM generate_series((SELECT start_day FROM span), CURRENT_DATE, '1 day') d
    LEFT JOIN public.scan_history s ON s.created_at::date = d::date
    GROUP BY 1
    ORDER BY 1
  ),
  brands AS (
    SELECT e.value::jsonb ->> 'brand' AS brand, count(*) AS n
    FROM public.scan_evidence e
    JOIN public.scan_history s ON s.id = e.scan_id
    WHERE e.title = 'BRAND_IMPERSONATION'
      AND s.created_at >= now() - interval '7 days'
      AND e.value IS NOT NULL
    GROUP BY 1
    ORDER BY 2 DESC
    LIMIT 5
  ),
  targets AS (
    SELECT target_kind, target_value, count(*) AS n, max(created_at) AS last_at
    FROM public.money_reports
    GROUP BY 1, 2
    ORDER BY 3 DESC
    LIMIT 5
  ),
  reports_daily AS (
    SELECT d::date AS day, count(r.id) AS n
    FROM generate_series((SELECT start_day FROM span), CURRENT_DATE, '1 day') d
    LEFT JOIN public.money_reports r ON r.created_at::date = d::date
    GROUP BY 1
    ORDER BY 1
  ),
  feeds AS (
    SELECT src.name,
           r.finished_at,
           coalesce(r.ok, false) AS ok,
           coalesce(r.written, 0) AS written,
           r.error
    FROM public.threat_sources src
    LEFT JOIN LATERAL (
      SELECT * FROM public.threat_feed_runs f
      WHERE f.source = src.name
      ORDER BY f.started_at DESC
      LIMIT 1
    ) r ON true
    ORDER BY src.name
  )
  SELECT jsonb_build_object(
    'days', GREATEST(LEAST(p_days, 90), 1),
    'daily', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'day', day, 'dangerous', dangerous, 'suspicious', suspicious,
        'safe', safe, 'unknown', unknown)) FROM daily), '[]'::jsonb),
    'brands', coalesce((SELECT jsonb_agg(jsonb_build_object('brand', brand, 'n', n)) FROM brands), '[]'::jsonb),
    'targets', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'kind', target_kind, 'value', target_value, 'n', n, 'last', last_at)) FROM targets), '[]'::jsonb),
    'reportsDaily', coalesce((SELECT jsonb_agg(jsonb_build_object('day', day, 'n', n)) FROM reports_daily), '[]'::jsonb),
    'feeds', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'name', name, 'finishedAt', finished_at, 'ok', ok, 'written', written, 'error', error)) FROM feeds), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.dashboard_owner(INT) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_owner(INT) TO service_role;

-- Admin is not something a signup can grant itself: the signup trigger only
-- accepts the two roles a person can be, and the owner is marked by hand.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(COALESCE(NEW.email, ''), '@', 1)),
        CASE WHEN NEW.raw_user_meta_data->>'role' = 'guardian' THEN 'guardian' ELSE 'senior' END
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
