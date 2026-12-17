-- ---------------------------------------------------------------------------
-- scan_history.verdict gains 'unknown'
--
-- A page that could not be opened was never checked, so the scanner now stores
-- it as 'unknown' instead of 'safe'. The original table allowed only the three
-- older values, so that write would fail and the scan would come back as a 500.
--
-- Safe to re-run: the existing verdict constraint is dropped by name lookup and
-- the wider one is added back.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
    existing text;
BEGIN
    FOR existing IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.scan_history'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%verdict%'
    LOOP
        EXECUTE format('ALTER TABLE public.scan_history DROP CONSTRAINT %I', existing);
    END LOOP;
END;
$$;

ALTER TABLE public.scan_history
    ADD CONSTRAINT scan_history_verdict_check
    CHECK (verdict IN ('safe', 'suspicious', 'dangerous', 'unknown'));
