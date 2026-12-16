-- Cyberguard / SentryAI backend schema
-- Target: Supabase (PostgreSQL 15+)
--
-- This file is the single source of truth for the database and is idempotent:
-- every object is created with IF NOT EXISTS, every policy and trigger is
-- dropped before it is recreated, and missing columns are added in place, so
-- re-running the whole script on an existing project is safe.
--
-- What the previous version of this file was missing (and this one adds):
--   * scan_history: risk_score, confidence_score, processing_status,
--     processed_at, processing_error (server.ts writes all five).
--   * the scan_evidence, incident_cases and notifications tables.
--   * the process_scan() RPC that server.ts calls after each scan.
--   * a handle_new_user() trigger, so a profile row exists on signup. Without
--     it every scan returned 403 "User profile not found".
--   * the enterprise_api_keys table (hashed keys, no plaintext at rest).
--   * a content_type check that accepts the values the app actually inserts.
-- Removed: the "Public profile lookup" policy, which exposed every profile to
-- anyone holding the anon key.

-- ---------------------------------------------------------------------------
-- 1. Timestamp helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 2. profiles
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE,
    full_name TEXT,
    language TEXT DEFAULT 'en' CHECK (language IN ('en', 'ar', 'fr', 'es', 'de', 'nl')),
    role TEXT DEFAULT 'senior' CHECK (role IN ('senior', 'guardian', 'admin')),
    guardian_id UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- ---------------------------------------------------------------------------
-- 3. scan_history
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scan_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    content_type TEXT NOT NULL,
    content_preview TEXT,
    verdict TEXT NOT NULL CHECK (verdict IN ('safe', 'suspicious', 'dangerous')),
    threat_type TEXT CHECK (threat_type IN ('phishing', 'scam', 'social_engineering', 'malware', 'none')),
    risk_level TEXT CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
    risk_score INTEGER,
    confidence_score INTEGER,
    processing_status TEXT,
    processed_at TIMESTAMPTZ,
    processing_error TEXT,
    explanation TEXT,
    language_detected TEXT CHECK (language_detected IN ('en', 'ar', 'fr', 'es', 'de', 'nl')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Columns added after the table first shipped.
ALTER TABLE public.scan_history ADD COLUMN IF NOT EXISTS risk_score INTEGER;
ALTER TABLE public.scan_history ADD COLUMN IF NOT EXISTS confidence_score INTEGER;
ALTER TABLE public.scan_history ADD COLUMN IF NOT EXISTS processing_status TEXT;
ALTER TABLE public.scan_history ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;
ALTER TABLE public.scan_history ADD COLUMN IF NOT EXISTS processing_error TEXT;

-- The app inserts url, email, phone, crypto_wallet, message, text, sms, image
-- and qr scans; the original check only allowed the first five.
ALTER TABLE public.scan_history DROP CONSTRAINT IF EXISTS scan_history_content_type_check;
ALTER TABLE public.scan_history ADD CONSTRAINT scan_history_content_type_check
    CHECK (content_type IN ('url', 'email', 'phone', 'crypto_wallet', 'message', 'text', 'sms', 'image', 'qr'));

ALTER TABLE public.scan_history DROP CONSTRAINT IF EXISTS scan_history_processing_status_check;
ALTER TABLE public.scan_history ADD CONSTRAINT scan_history_processing_status_check
    CHECK (processing_status IS NULL OR processing_status IN ('queued', 'processing', 'completed', 'failed'));

-- ---------------------------------------------------------------------------
-- 4. scan_evidence (one row per signal behind a scan verdict)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scan_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id UUID REFERENCES public.scan_history(id) ON DELETE CASCADE NOT NULL,
    evidence_type TEXT NOT NULL,
    title TEXT,
    value TEXT,
    source TEXT,
    verification_status TEXT,
    confidence INTEGER,
    forensic_layer TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 5. incident_cases (opened by process_scan for flagged scans)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.incident_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    related_scan UUID REFERENCES public.scan_history(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved', 'dismissed')),
    severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    summary TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 6. notifications (what the user or guardian is told about an incident)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_id UUID REFERENCES public.incident_cases(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 7. family_alerts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.family_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    senior_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    guardian_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    alert_type TEXT NOT NULL,
    threat_id UUID REFERENCES public.scan_history(id) ON DELETE SET NULL,
    message TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    action_taken TEXT CHECK (action_taken IN ('deleted', 'blocked', 'called', 'reported')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- The app raises critical_threat, sos_manual and family_link_established.
ALTER TABLE public.family_alerts DROP CONSTRAINT IF EXISTS family_alerts_alert_type_check;
ALTER TABLE public.family_alerts ADD CONSTRAINT family_alerts_alert_type_check
    CHECK (alert_type IN ('critical_threat', 'sos_manual', 'weekly_report', 'checkin_reminder', 'family_link_established'));

-- ---------------------------------------------------------------------------
-- 8. blocked_senders
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blocked_senders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    senior_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    blocked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    sender_value TEXT NOT NULL,
    sender_type TEXT CHECK (sender_type IN ('phone', 'email', 'domain')),
    reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 9. enterprise_api_keys
-- Only the SHA-256 hash of a key is stored, never the key itself. Written and
-- read by server.ts with the service role; no client policies on purpose.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enterprise_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key_hash TEXT NOT NULL UNIQUE,
    key_prefix TEXT NOT NULL,
    company_name TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'Standard' CHECK (tier IN ('Standard', 'Enterprise', 'Unlimited')),
    rate_limit_per_min INTEGER NOT NULL DEFAULT 15,
    total_requests BIGINT NOT NULL DEFAULT 0,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_enterprise_api_keys_created_by ON public.enterprise_api_keys(created_by);

-- ---------------------------------------------------------------------------
-- 10. Signup trigger: every auth user gets a profile row
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(COALESCE(NEW.email, ''), '@', 1))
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
        RAISE NOTICE 'Could not create the auth.users trigger (needs the postgres role). Create it from the Supabase SQL editor as the project owner.';
END;
$$;

-- Backfill: existing auth users without a profile row.
DO $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name)
    SELECT u.id, u.email, split_part(COALESCE(u.email, ''), '@', 1)
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE p.id IS NULL
    ON CONFLICT (id) DO NOTHING;
EXCEPTION
    WHEN insufficient_privilege THEN
        RAISE NOTICE 'Could not read auth.users to backfill profiles; new signups are still handled by the trigger.';
END;
$$;

-- ---------------------------------------------------------------------------
-- 11. process_scan(): opens an incident and a notification for flagged scans
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_scan(p_scan_id UUID)
RETURNS VOID AS $$
DECLARE
    v_scan public.scan_history%ROWTYPE;
    v_incident_id UUID;
BEGIN
    SELECT * INTO v_scan FROM public.scan_history WHERE id = p_scan_id;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF v_scan.verdict NOT IN ('dangerous', 'suspicious') THEN
        RETURN;
    END IF;

    SELECT id INTO v_incident_id
    FROM public.incident_cases
    WHERE related_scan = p_scan_id
    LIMIT 1;

    IF v_incident_id IS NULL THEN
        INSERT INTO public.incident_cases (related_scan, user_id, status, severity, summary)
        VALUES (
            p_scan_id,
            v_scan.user_id,
            'open',
            CASE WHEN v_scan.risk_level IN ('high', 'critical') THEN 'high' ELSE 'medium' END,
            COALESCE(v_scan.explanation, 'A scan was flagged for review.')
        )
        RETURNING id INTO v_incident_id;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE incident_id = v_incident_id) THEN
        INSERT INTO public.notifications (incident_id, user_id, title, body)
        VALUES (
            v_incident_id,
            v_scan.user_id,
            'Security alert',
            COALESCE(v_scan.explanation, 'A scan was flagged for review.')
        );
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ---------------------------------------------------------------------------
-- 12. updated_at triggers
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS tr_profiles_updated_at ON public.profiles;
CREATE TRIGGER tr_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS tr_scan_history_updated_at ON public.scan_history;
CREATE TRIGGER tr_scan_history_updated_at BEFORE UPDATE ON public.scan_history FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS tr_family_alerts_updated_at ON public.family_alerts;
CREATE TRIGGER tr_family_alerts_updated_at BEFORE UPDATE ON public.family_alerts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS tr_blocked_senders_updated_at ON public.blocked_senders;
CREATE TRIGGER tr_blocked_senders_updated_at BEFORE UPDATE ON public.blocked_senders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS tr_incident_cases_updated_at ON public.incident_cases;
CREATE TRIGGER tr_incident_cases_updated_at BEFORE UPDATE ON public.incident_cases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- 13. Row level security
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_senders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enterprise_api_keys ENABLE ROW LEVEL SECURITY;

-- Policies are dropped first so the script can be re-run.
DROP POLICY IF EXISTS "Users read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Guardians read linked seniors profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public profile lookup" ON public.profiles;

DROP POLICY IF EXISTS "Users manage own scans" ON public.scan_history;
DROP POLICY IF EXISTS "Guardians read linked seniors scans" ON public.scan_history;

DROP POLICY IF EXISTS "Users read own scan evidence" ON public.scan_evidence;
DROP POLICY IF EXISTS "Guardians read linked seniors evidence" ON public.scan_evidence;

DROP POLICY IF EXISTS "Users read own incidents" ON public.incident_cases;
DROP POLICY IF EXISTS "Users update own incidents" ON public.incident_cases;
DROP POLICY IF EXISTS "Guardians read linked seniors incidents" ON public.incident_cases;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;

DROP POLICY IF EXISTS "Guardians manage family alerts" ON public.family_alerts;
DROP POLICY IF EXISTS "Seniors read own alerts" ON public.family_alerts;

DROP POLICY IF EXISTS "Guardians manage blocked lists" ON public.blocked_senders;
DROP POLICY IF EXISTS "Seniors read their blocked list" ON public.blocked_senders;

-- profiles: a user sees and edits only their own row, plus their linked seniors.
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Guardians read linked seniors profiles" ON public.profiles FOR SELECT USING (guardian_id = auth.uid());

-- scan_history
CREATE POLICY "Users manage own scans" ON public.scan_history FOR ALL USING (auth.uid() = user_id);
CREATE POLICY "Guardians read linked seniors scans" ON public.scan_history FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = public.scan_history.user_id AND guardian_id = auth.uid())
);

-- scan_evidence: reachable through the scan it belongs to.
CREATE POLICY "Users read own scan evidence" ON public.scan_evidence FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.scan_history WHERE id = public.scan_evidence.scan_id AND user_id = auth.uid())
);
CREATE POLICY "Guardians read linked seniors evidence" ON public.scan_evidence FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.scan_history s
        JOIN public.profiles p ON p.id = s.user_id
        WHERE s.id = public.scan_evidence.scan_id AND p.guardian_id = auth.uid()
    )
);

-- incident_cases
CREATE POLICY "Users read own incidents" ON public.incident_cases FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users update own incidents" ON public.incident_cases FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Guardians read linked seniors incidents" ON public.incident_cases FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = public.incident_cases.user_id AND guardian_id = auth.uid())
);

-- notifications
CREATE POLICY "Users read own notifications" ON public.notifications FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users update own notifications" ON public.notifications FOR UPDATE USING (auth.uid() = user_id);

-- family_alerts
CREATE POLICY "Guardians manage family alerts" ON public.family_alerts FOR ALL USING (auth.uid() = guardian_id);
CREATE POLICY "Seniors read own alerts" ON public.family_alerts FOR SELECT USING (auth.uid() = senior_id);

-- blocked_senders
CREATE POLICY "Guardians manage blocked lists" ON public.blocked_senders FOR ALL USING (auth.uid() = blocked_by);
CREATE POLICY "Seniors read their blocked list" ON public.blocked_senders FOR SELECT USING (auth.uid() = senior_id);

-- enterprise_api_keys: no policies. Only the service role (server.ts) touches it.

-- ---------------------------------------------------------------------------
-- 14. Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_guardian ON public.profiles(guardian_id);
CREATE INDEX IF NOT EXISTS idx_scan_history_user_id ON public.scan_history(user_id);
CREATE INDEX IF NOT EXISTS idx_scan_history_created_at_desc ON public.scan_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_history_verdict ON public.scan_history(verdict);
CREATE INDEX IF NOT EXISTS idx_scan_history_risk ON public.scan_history(risk_level);
CREATE INDEX IF NOT EXISTS idx_scan_evidence_scan_id ON public.scan_evidence(scan_id);
CREATE INDEX IF NOT EXISTS idx_incident_cases_related_scan ON public.incident_cases(related_scan);
CREATE INDEX IF NOT EXISTS idx_incident_cases_user_id ON public.incident_cases(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_incident_id ON public.notifications(incident_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_family_alerts_guardian_unread ON public.family_alerts(guardian_id, is_read);
CREATE INDEX IF NOT EXISTS idx_family_alerts_senior ON public.family_alerts(senior_id);
CREATE INDEX IF NOT EXISTS idx_blocked_senders_senior ON public.blocked_senders(senior_id);
