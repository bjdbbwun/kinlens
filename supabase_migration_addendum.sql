-- Addendum to supabase_migration.sql, for the deployed sussbury client.
-- Run this after the migration. It is idempotent: safe to run twice.
--
-- Why it exists. The migration is written for the newer app that ships with this repo
-- which has a server. The deployed sussbury app talks to Supabase directly with
-- the anon key, and it needs three things the migration does not give it:
--
--   1. A signup trigger that keeps the role the user picked. sussbury sends
--      { full_name, role } as auth metadata; the migration's trigger ignores
--      role, so every new guardian would be created as a senior.
--   2. A policy that lets a senior raise an alert about themselves. The
--      migration only lets a guardian write family_alerts, so the SOS button and
--      the critical-threat alert would be rejected for every senior.
--   3. A scoped way to link a family member by email. sussbury does that with
--      "select from profiles where email = ..." plus "update profiles set
--      guardian_id = ..." on someone else's row. The first only worked because
--      of the permissive "Public profile lookup" policy (which let anyone with
--      the anon key read every profile), and the second is refused by
--      "Users update own profile". Replacing both with one function keeps the
--      feature without exposing the table.

-- ---------------------------------------------------------------------------
-- 0. Columns this file relies on
--    The migration adds these too. They are repeated here, guarded, so this file
--    is safe on a project whose profiles table predates them and on one where the
--    migration has already run.
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'senior';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS guardian_id UUID REFERENCES public.profiles(id);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- ---------------------------------------------------------------------------
-- 1. Signup trigger: keep the role the user chose
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(
            NEW.raw_user_meta_data->>'full_name',
            NEW.raw_user_meta_data->>'name',
            split_part(COALESCE(NEW.email, ''), '@', 1)
        ),
        CASE
            WHEN NEW.raw_user_meta_data->>'role' IN ('senior', 'guardian', 'admin')
                THEN NEW.raw_user_meta_data->>'role'
            ELSE 'senior'
        END
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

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

-- ---------------------------------------------------------------------------
-- 2. Seniors can raise an alert about themselves, for their guardian
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Seniors raise own alerts" ON public.family_alerts;
CREATE POLICY "Seniors raise own alerts" ON public.family_alerts
    FOR INSERT WITH CHECK (auth.uid() = senior_id);

-- ---------------------------------------------------------------------------
-- 3. Link a family member by email, without opening the profiles table
--    Call it from the client instead of the select + update pair:
--      supabase.rpc('link_family_member_by_email', { p_email: seniorEmail })
--    It returns one row (id, full_name) or raises an error with a message the
--    UI can show as-is.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_family_member_by_email(p_email TEXT)
RETURNS TABLE (id UUID, full_name TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_target public.profiles%ROWTYPE;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Sign in first.' USING ERRCODE = '28000';
    END IF;

    IF p_email IS NULL OR length(trim(p_email)) = 0 THEN
        RAISE EXCEPTION 'An email address is required.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_target
    FROM public.profiles
    WHERE lower(email) = lower(trim(p_email))
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No account found with this email.' USING ERRCODE = 'P0002';
    END IF;

    IF v_target.id = v_caller THEN
        RAISE EXCEPTION 'You cannot link your own account.' USING ERRCODE = '22023';
    END IF;

    IF v_target.guardian_id IS NOT NULL AND v_target.guardian_id <> v_caller THEN
        RAISE EXCEPTION 'That person is already linked to another guardian.' USING ERRCODE = '23505';
    END IF;

    UPDATE public.profiles
       SET guardian_id = v_caller,
           updated_at = now()
     WHERE id = v_target.id;

    RETURN QUERY SELECT v_target.id, v_target.full_name;
END;
$$;

REVOKE ALL ON FUNCTION public.link_family_member_by_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.link_family_member_by_email(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- Client change that goes with item 3 (sussbury: src/components/FamilyShield.tsx)
--
-- Replace this pair:
--   const { data: seniorProfile, error: findError } = await supabase
--     .from('profiles').select('id, full_name').eq('email', seniorEmail).single();
--   ...
--   await supabase.from('profiles').update({ guardian_id: currentUser.user.id })
--     .eq('id', foundProfile.id);
--
-- with:
--   const { data: linked, error: linkError } = await supabase
--     .rpc('link_family_member_by_email', { p_email: seniorEmail });
--   if (linkError) throw new Error(linkError.message);
--   const foundProfile = linked?.[0];
--
-- Everything else in that handler (the family_alerts insert, the success
-- message) keeps working unchanged.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Check after running: as a signed-in user, this should return only your own
-- profile plus the profiles of people you are the guardian of.
--   select id, full_name, role, guardian_id from public.profiles;
-- ---------------------------------------------------------------------------
