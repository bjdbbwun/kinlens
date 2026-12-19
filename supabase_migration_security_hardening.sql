-- ---------------------------------------------------------------------------
-- Security hardening, from the audit of 2026-12-19
--
-- Rewritten on 2026-12-19 against the live database, not against the schema
-- this file used to assume. Three things it got wrong, and what changed:
--
--   * rate_limit_windows already existed with (bucket, window_start, hits).
--     The file created a `count` column that was never there, so the function
--     body referenced a column Postgres could not resolve and the whole file
--     stopped on SQLSTATE 42703. The table and the function now use `hits`,
--     which is what the live table and the live function have always had.
--   * the live signup function reads role from the signup metadata, and the
--     signup screen offers guardian or senior on purpose: hard-coding 'senior'
--     here would have taken the family feature away from every new account.
--     The metadata is now allowed to choose between those two and nothing
--     else. 'admin' can never come out of signup, and no account can promote
--     itself afterwards.
--   * the earlier grant list handed authenticated UPDATE on profiles.guardian_id.
--     Nothing in the client writes that column: an account is linked by
--     accept_family_invite or by link_senior_to_me, both SECURITY DEFINER. The
--     column stays out of the client's reach.
--
-- Verified after running (each of these is the check, not the intent):
--   select has_function_privilege('anon','public.ingest_threat_entries(text,text,jsonb)','execute');   -- false
--   select has_function_privilege('authenticated','public.ingest_threat_entries(text,text,jsonb)','execute'); -- false
--   select tgname from pg_trigger where tgname='tr_profiles_role_guard';                                -- one row
--   select grantee, privilege_type, column_name from information_schema.column_privileges
--     where table_name='profiles' and grantee in ('anon','authenticated') and privilege_type='UPDATE';
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

-- 1. Threat ingest: service role only, and only for a source that exists -------
-- Live, this function had no source check and was executable by anon and by
-- every signed-in account: anyone holding the public anon key could plant a
-- domain and make a bank come back dangerous. The source check means a planted
-- row at least has to name a feed Sussbury already trusts.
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

-- 2. Signup: guardian or senior, chosen by the person, and nothing else -------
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

-- 3. The rate limiter. The table is the live one: `hits`, not `count`. --------
CREATE TABLE IF NOT EXISTS public.rate_limit_windows (
    bucket TEXT NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    hits INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (bucket, window_start)
);

ALTER TABLE public.rate_limit_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limit_windows FROM anon, authenticated;

-- Dropped first, every overload of it: CREATE OR REPLACE refuses a change of
-- return type, and a single DROP by one signature leaves other overloads
-- behind, after which Postgres cannot choose between them at call time.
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
    INSERT INTO public.rate_limit_windows (bucket, window_start, hits)
    VALUES (p_bucket, p_window_start, 1)
    ON CONFLICT (bucket, window_start)
    DO UPDATE SET hits = public.rate_limit_windows.hits + 1
    RETURNING hits;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.rate_limit_hit(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(TEXT, TIMESTAMPTZ) TO service_role;

-- 4. A profile that is not Yassin's must not be an admin. Run this and read the
--    result before changing anything; the audit asked for the check, not a
--    silent demotion.
--    SELECT id, email, role FROM public.profiles WHERE role = 'admin';

-- 5. The threat tables are read and written by the server only.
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
--    guardian_id is deliberately not in that list.
REVOKE ALL ON public.profiles FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, language) ON public.profiles TO authenticated;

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

-- 7. A trusted contact is the owner's own address book. RLS already scopes it
--    to auth.uid() = owner_id; anon has no business holding table grants on it.
REVOKE ALL ON public.trusted_contacts FROM anon;

-- 8. Linking a family member by email is gone. It was SECURITY DEFINER, granted
--    to authenticated, and it wrote guardian_id on somebody else's row: any
--    signed-in caller who knew an address could attach that person to themselves
--    and with it read their profile, their scans and their evidence, and write
--    their alerts. Its errors also told the caller which addresses exist.
--    supabase_migration_family_invites.sql replaces it with an invite the
--    person accepts on their own account.
DROP FUNCTION IF EXISTS public.link_family_member_by_email(TEXT);
