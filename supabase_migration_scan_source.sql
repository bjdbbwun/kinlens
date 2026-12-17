-- ---------------------------------------------------------------------------
-- Every scan is recorded, whoever started it
--
-- Until now a scan row needed a user, so a scan the project runs on its own
-- account had nowhere to land. The row now carries a source and the user
-- reference becomes optional:
--
--   source = 'user'   a person checking a link in the app
--   source = 'system' the project measuring a site itself
--
-- Existing rows keep 'user', which is what they were.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

ALTER TABLE public.scan_history ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.scan_history ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'user';

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'scan_history_source_check'
          AND conrelid = 'public.scan_history'::regclass
    ) THEN
        ALTER TABLE public.scan_history DROP CONSTRAINT scan_history_source_check;
    END IF;
    ALTER TABLE public.scan_history
        ADD CONSTRAINT scan_history_source_check CHECK (source IN ('user', 'system'));
END;
$$;

CREATE INDEX IF NOT EXISTS idx_scan_history_source ON public.scan_history (source, created_at DESC);
