-- ---------------------------------------------------------------------------
-- Security hardening, from the audit of 2026-12-19
--
-- Three holes, all reachable with the anon key:
--   1. ingest_threat_entries was SECURITY DEFINER and never revoked, so anyone
--      could write threat entries and make a bank or a competitor come back
--      dangerous.
--   2. the signup path could carry a role from user metadata, and 'admin' was
--      accepted.
--   3. the rate limiter's table and function were never granted to the role
--      that calls them, so the counter never ran.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

-- 1. Threat ingest: service role only, and only for a source that exists -------
CREATE OR REPLACE FUNCTION public.ingest_threat_entries(
    p_source TEXT,
    p_kind TEXT,
    p_entries JSONB
)
RETURNS INTEGER AS $$
DECLARE
    written INTEGER;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.threat_sources WHERE name = p_source) THEN
        RAISE EXCEPTION 'unknown threat source: %', p_source;
    END IF;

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

REVOKE ALL ON FUNCTION public.ingest_threat_entries(TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_threat_entries(TEXT, TEXT, JSONB) TO service_role;

-- 2. Signup: a new account is a senior, whatever its metadata says -------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(COALESCE(NEW.email, ''), '@', 1)),
        'senior'
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- The auth schema belongs to Supabase, not to this migration. If the role that
-- runs this file cannot touch it, that must not take the rest of the file down
-- with it: the rate limiter and the table grants below are the audit's other
-- findings and they have nothing to do with this trigger.
DO $$
BEGIN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
        AFTER INSERT ON auth.users
        FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
EXCEPTION
    WHEN insufficient_privilege THEN
        RAISE NOTICE 'Could not recreate the auth.users trigger; run this file as the project owner in the Supabase SQL editor.';
END;
$$;

-- 3. The rate limiter, committed here because it only existed in the live
--    database. Without the grant the counter never ran and every limit was
--    inert.
CREATE TABLE IF NOT EXISTS public.rate_limit_windows (
    bucket TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (bucket, window_start)
);

ALTER TABLE public.rate_limit_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limit_windows FROM anon, authenticated;

-- Dropped first, every overload of it: if the live function was created with a
-- different signature or return type, CREATE OR REPLACE refuses it, and a
-- migration that fails halfway is worse than one that was never run. A single
-- DROP by one signature leaves the other overloads behind, and Postgres then
-- cannot choose between them at call time.
DO $$
DECLARE
    overload RECORD;
BEGIN
    FOR overload IN
        SELECT p.oid::regprocedure AS signature
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'rate_limit_hit'
    LOOP
        EXECUTE format('DROP FUNCTION %s', overload.signature);
    END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.rate_limit_hit(p_bucket TEXT, p_window_start TIMESTAMPTZ)
RETURNS INTEGER AS $$
    INSERT INTO public.rate_limit_windows (bucket, window_start, count)
    VALUES (p_bucket, p_window_start, 1)
    ON CONFLICT (bucket, window_start)
    DO UPDATE SET count = public.rate_limit_windows.count + 1
    RETURNING count;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.rate_limit_hit(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(TEXT, TIMESTAMPTZ) TO service_role;

-- 4. A profile that is not Yassin's must not be an admin. Run this and read the
--    result before changing anything; the audit asked for the check, not a
--    silent demotion.
--    SELECT id, email, role FROM public.profiles WHERE role = 'admin';

-- 5. The threat tables are read and written by the server only. They hold a
--    public list of domains, but nothing about who reported what, and no client
--    has any reason to touch them.
ALTER TABLE public.threat_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.threat_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.threat_feed_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.threat_entries FROM anon, authenticated;
REVOKE ALL ON public.threat_sources FROM anon, authenticated;
REVOKE ALL ON public.threat_feed_runs FROM anon, authenticated;

-- 6. A profile is not a place an account writes freely. The earlier fix was
--    REVOKE UPDATE (role) ON public.profiles, which does nothing: Supabase
--    grants ALL on the table to anon and authenticated, and a column-level
--    revoke does not take a column out of a table-level grant. The table grant
--    goes, and only the columns a person may edit for themselves come back.
REVOKE UPDATE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (full_name, language, guardian_id, updated_at) ON public.profiles TO authenticated;

-- avatar_url is not in this schema today. If it is added later, this keeps the
-- grant list honest instead of quietly leaving the column unwritable.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'avatar_url'
    ) THEN
        EXECUTE 'GRANT UPDATE (avatar_url) ON public.profiles TO authenticated';
    END IF;
END;
$$;

-- Belt and braces: even if a grant comes back by hand or through a future
-- default privilege, a signed-in caller cannot move a role. The service role
-- (the server) carries no auth.uid(), so admin work still runs.
CREATE OR REPLACE FUNCTION public.profiles_role_is_not_self_service()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL THEN
        RAISE EXCEPTION 'role is not something an account changes about itself' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_profiles_role_guard ON public.profiles;
CREATE TRIGGER tr_profiles_role_guard
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.profiles_role_is_not_self_service();

-- 7. Linking a family member by email is gone. It was SECURITY DEFINER, granted
--    to authenticated, and it wrote guardian_id on somebody else's row: any
--    signed-in caller who knew an address could attach that person to themselves
--    and with it read their profile, their scans and their evidence, and write
--    their alerts. Its errors also told the caller which addresses exist.
--    supabase_migration_family_invites.sql replaces it with an invite the
--    person accepts on their own account.
DROP FUNCTION IF EXISTS public.link_family_member_by_email(TEXT);
