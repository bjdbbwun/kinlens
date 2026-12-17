-- ---------------------------------------------------------------------------
-- Set-based upsert for the threat ingest.
--
-- The first version upserted from the function in chunks of 1000 rows, which is
-- a round trip per chunk: the StevenBlack list alone is about 200k entries and
-- the ingest timed out at 30 seconds before writing anything. One call that
-- takes the whole parsed list and upserts it in a single statement keeps the
-- job inside the function's time budget.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ingest_threat_entries(
    p_source TEXT,
    p_kind TEXT,
    p_entries JSONB
)
RETURNS INTEGER AS $$
DECLARE
    written INTEGER;
BEGIN
    INSERT INTO public.threat_entries (source, kind, entry, host, first_seen, last_seen)
    SELECT p_source,
           p_kind,
           item->>'entry',
           item->>'host',
           NOW(),
           NOW()
    FROM jsonb_array_elements(p_entries) AS item
    WHERE item->>'entry' IS NOT NULL
      AND item->>'host' IS NOT NULL
    ON CONFLICT (source, kind, entry) DO UPDATE SET last_seen = NOW();

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
