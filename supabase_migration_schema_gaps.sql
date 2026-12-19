-- ===========================================================================
-- Two things the code calls that no migration created
--
-- Found by reading every .from() and .rpc() in the code against every CREATE
-- in the migration files. Both are live: the family screen writes to a table
-- that does not exist, and the offline blocklist asks for a function that does
-- not exist, so both fail at runtime and say nothing useful.
--
-- Safe to re-run.
-- ===========================================================================

-- 1. trusted_contacts: the numbers the family screen holds -------------------
-- The screen selects id, name, relationship, phone, email, ordered by
-- created_at, and inserts owner_id. A person reads and writes their own rows
-- only: these are the numbers an SOS goes to, so another account reading them
-- would be a list of who to impersonate.
CREATE TABLE IF NOT EXISTS public.trusted_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    relationship TEXT,
    phone TEXT NOT NULL,
    email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trusted_contacts_owner ON public.trusted_contacts (owner_id);

ALTER TABLE public.trusted_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own contacts read" ON public.trusted_contacts;
DROP POLICY IF EXISTS "Own contacts write" ON public.trusted_contacts;
DROP POLICY IF EXISTS "Own contacts update" ON public.trusted_contacts;
DROP POLICY IF EXISTS "Own contacts delete" ON public.trusted_contacts;

CREATE POLICY "Own contacts read" ON public.trusted_contacts
    FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "Own contacts write" ON public.trusted_contacts
    FOR INSERT WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Own contacts update" ON public.trusted_contacts
    FOR UPDATE USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Own contacts delete" ON public.trusted_contacts
    FOR DELETE USING (auth.uid() = owner_id);

REVOKE ALL ON public.trusted_contacts FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trusted_contacts TO authenticated;

-- 2. threat_hosts: the hosts the offline filter is built from ---------------
-- Returns one host per line, from enabled sources only, so a source switched
-- off for licence reasons stops feeding the phone copy too. Service role only:
-- the whole table on one string is not something a browser should be able to
-- pull in one call.
CREATE OR REPLACE FUNCTION public.threat_hosts()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT coalesce(string_agg(DISTINCT e.host, E'\n'), '')
    FROM public.threat_entries e
    JOIN public.threat_sources s ON s.name = e.source
    WHERE s.enabled = true AND e.host IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.threat_hosts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.threat_hosts() TO service_role;

-- ---------------------------------------------------------------------------
-- Check after running:
--   select count(*) from public.trusted_contacts;
--   select length(public.threat_hosts()) as chars;
-- ---------------------------------------------------------------------------
