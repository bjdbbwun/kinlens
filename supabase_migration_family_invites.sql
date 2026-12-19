-- ===========================================================================
-- Family links by invite, not by writing somebody else's row
--
-- The old link_family_member_by_email was SECURITY DEFINER, granted to
-- authenticated, and it wrote guardian_id on the row of whoever the caller
-- named. That is a stranger's consent taken by knowing their address, and it
-- came with read on their profile, their scans and their evidence, and write on
-- their alerts. Its error messages also told the caller which addresses exist.
--
-- Here a guardian creates an invite for an address, and the person accepts it
-- while signed in. Nothing is linked until the person whose account it is says
-- yes, no call writes another account's row, and no call says whether an
-- address has an account.
--
-- Safe to re-run.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS public.family_invites (
    token UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    guardian_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    invitee_email TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '7 days',
    accepted_at TIMESTAMPTZ,
    accepted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_family_invites_guardian ON public.family_invites (guardian_id);

-- One open invite per guardian per address: a second tap returns the first one
-- rather than filling the table with tokens.
CREATE UNIQUE INDEX IF NOT EXISTS idx_family_invites_open
    ON public.family_invites (guardian_id, lower(invitee_email))
    WHERE accepted_at IS NULL;

-- The token is the credential. No client reads this table directly; both
-- functions below are the only door.
ALTER TABLE public.family_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.family_invites FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- The guardian's side: mint an invite for an address
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_family_invite(p_email TEXT)
RETURNS TABLE (token UUID, expires_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_email TEXT := lower(trim(coalesce(p_email, '')));
    v_own TEXT;
    v_invite public.family_invites%ROWTYPE;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Sign in first.' USING ERRCODE = '28000';
    END IF;

    IF v_email = '' OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
        RAISE EXCEPTION 'An email address is required.' USING ERRCODE = '22023';
    END IF;

    SELECT lower(email) INTO v_own FROM auth.users WHERE id = v_caller;
    IF v_own IS NOT NULL AND v_own = v_email THEN
        RAISE EXCEPTION 'You cannot invite your own account.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_invite
    FROM public.family_invites
    WHERE guardian_id = v_caller AND lower(invitee_email) = v_email AND accepted_at IS NULL
    LIMIT 1;

    IF FOUND THEN
        -- The same invite comes back. Whether the address has an account, and
        -- whether it already accepted, is not something this call reports.
        RETURN QUERY SELECT v_invite.token, v_invite.expires_at;
        RETURN;
    END IF;

    INSERT INTO public.family_invites (guardian_id, invitee_email)
    VALUES (v_caller, v_email)
    RETURNING * INTO v_invite;

    RETURN QUERY SELECT v_invite.token, v_invite.expires_at;
END;
$$;

-- ---------------------------------------------------------------------------
-- The invited person's side: accept, on their own account only
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_family_invite(p_token UUID)
RETURNS TABLE (guardian_id UUID, guardian_name TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_caller UUID := auth.uid();
    v_email TEXT;
    v_invite public.family_invites%ROWTYPE;
BEGIN
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Sign in first.' USING ERRCODE = '28000';
    END IF;

    -- The address comes from auth.users, which the account cannot edit, not
    -- from profiles.email, which it can.
    SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_caller;
    IF v_email IS NULL THEN
        RAISE EXCEPTION 'This invite is not usable.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_invite FROM public.family_invites WHERE token = p_token FOR UPDATE;

    -- One answer for every way this can fail: no such token, expired, already
    -- used, sent to another address, already linked to someone else. A wrong
    -- token and a used one must not be distinguishable, or the function becomes
    -- a way to ask which invites exist. The detail goes to the log, not to the
    -- caller.
    IF NOT FOUND THEN
        RAISE NOTICE 'invite not found';
        RAISE EXCEPTION 'This invite is not usable.' USING ERRCODE = '22023';
    END IF;

    IF v_invite.accepted_at IS NOT NULL THEN
        RAISE NOTICE 'invite already accepted';
        RAISE EXCEPTION 'This invite is not usable.' USING ERRCODE = '22023';
    END IF;

    IF v_invite.expires_at < now() THEN
        RAISE NOTICE 'invite expired';
        RAISE EXCEPTION 'This invite is not usable.' USING ERRCODE = '22023';
    END IF;

    IF lower(v_invite.invitee_email) <> v_email THEN
        RAISE NOTICE 'invite addressed to another account';
        RAISE EXCEPTION 'This invite is not usable.' USING ERRCODE = '22023';
    END IF;

    IF v_invite.guardian_id = v_caller THEN
        RAISE NOTICE 'invite from the same account';
        RAISE EXCEPTION 'This invite is not usable.' USING ERRCODE = '22023';
    END IF;

    -- Only the caller's own row, and only when nobody is linked yet.
    UPDATE public.profiles
       SET guardian_id = v_invite.guardian_id,
           updated_at = now()
     WHERE id = v_caller
       AND (guardian_id IS NULL OR guardian_id = v_invite.guardian_id);

    IF NOT FOUND THEN
        RAISE NOTICE 'caller already linked to another guardian';
        RAISE EXCEPTION 'This invite is not usable.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.family_invites
       SET accepted_at = now(), accepted_by = v_caller
     WHERE token = p_token;

    RETURN QUERY
        SELECT v_invite.guardian_id, coalesce(p.full_name, '')
        FROM public.profiles p
        WHERE p.id = v_invite.guardian_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_family_invite(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_family_invite(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.accept_family_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_family_invite(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- Check after running:
--   select guardian_id, invitee_email, created_at, accepted_at
--   from public.family_invites order by created_at desc limit 20;
-- ---------------------------------------------------------------------------
