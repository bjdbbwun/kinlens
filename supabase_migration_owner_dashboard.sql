-- ---------------------------------------------------------------------------
-- Aggregates for the owner dashboard.
--
-- One call returns everything the screen draws, already grouped: the caller
-- never reads rows. Every series is dense over the range (a day with no scans
-- returns a zero, so the chart has a real baseline), and the brand list comes
-- from the signals actually recorded against each scan.
--
-- p_brand narrows every series to the scans that recorded that brand, so the
-- filter changes the chart and the counts together, not just a label.
--
-- Service role only: the API checks the owner before calling it.
-- Safe to re-run.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.dashboard_owner(INT);
DROP FUNCTION IF EXISTS public.dashboard_owner(INT, TEXT);

CREATE OR REPLACE FUNCTION public.dashboard_owner(p_days INT DEFAULT 14, p_brand TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH span AS (
    SELECT (CURRENT_DATE - (GREATEST(LEAST(p_days, 90), 1) - 1))::date AS start_day
  ),
  branded AS (
    SELECT DISTINCT e.scan_id
    FROM public.scan_evidence e
    WHERE p_brand IS NOT NULL
      AND e.title = 'BRAND_IMPERSONATION'
      AND e.value IS NOT NULL
      AND e.value::jsonb ->> 'brand' = p_brand
  ),
  scoped AS (
    SELECT s.* FROM public.scan_history s
    WHERE s.created_at::date >= (SELECT start_day FROM span)
      AND (p_brand IS NULL OR s.id IN (SELECT scan_id FROM branded))
  ),
  daily AS (
    SELECT d::date AS day,
           count(s.id) FILTER (WHERE s.verdict = 'dangerous') AS dangerous,
           count(s.id) FILTER (WHERE s.verdict = 'suspicious') AS suspicious,
           count(s.id) FILTER (WHERE s.verdict = 'safe') AS safe,
           count(s.id) FILTER (WHERE s.verdict = 'unknown') AS unknown
    FROM generate_series((SELECT start_day FROM span), CURRENT_DATE, '1 day') d
    LEFT JOIN scoped s ON s.created_at::date = d::date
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
           src.enabled,
           src.licence,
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
    ORDER BY src.enabled DESC, src.name
  )
  SELECT jsonb_build_object(
    'days', GREATEST(LEAST(p_days, 90), 1),
    'brand', p_brand,
    'daily', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'day', day, 'dangerous', dangerous, 'suspicious', suspicious,
        'safe', safe, 'unknown', unknown)) FROM daily), '[]'::jsonb),
    'brands', coalesce((SELECT jsonb_agg(jsonb_build_object('brand', brand, 'n', n)) FROM brands), '[]'::jsonb),
    'targets', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'kind', target_kind, 'value', target_value, 'n', n, 'last', last_at)) FROM targets), '[]'::jsonb),
    'reportsDaily', coalesce((SELECT jsonb_agg(jsonb_build_object('day', day, 'n', n)) FROM reports_daily), '[]'::jsonb),
    'feeds', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'name', name, 'enabled', enabled, 'licence', licence,
        'finishedAt', finished_at, 'ok', ok, 'written', written, 'error', error)) FROM feeds), '[]'::jsonb),
    -- Failures a person still has to see. A red row in a list nobody opens is
    -- not an alert, so these come back at the top of the payload.
    'alerts', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'source', source, 'message', message, 'at', created_at) ORDER BY created_at DESC)
        FROM (SELECT a.source, a.message, a.created_at
              FROM public.feed_alerts a
              JOIN public.threat_sources s ON s.name = a.source AND s.enabled
              WHERE a.acknowledged_at IS NULL
              ORDER BY a.created_at DESC LIMIT 5) alerts), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.dashboard_owner(INT, TEXT) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_owner(INT, TEXT) TO service_role;
