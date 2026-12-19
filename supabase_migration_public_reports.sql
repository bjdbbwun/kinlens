-- ---------------------------------------------------------------------------
-- Public report pages
--
-- Two changes to money_reports:
--   1. a link is a third kind of value, next to a phone number and an account
--   2. one account files one report per value, enforced by a unique index
--      instead of only by the daily rate limit
--
-- Nothing here stores who reported what: reporter_key is still a salted hash,
-- used for the limit and the uniqueness rule, and never returned or shown.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

ALTER TABLE public.money_reports DROP CONSTRAINT IF EXISTS money_reports_target_kind_check;
ALTER TABLE public.money_reports
  ADD CONSTRAINT money_reports_target_kind_check CHECK (target_kind IN ('phone', 'account', 'link'));

-- The same account and the same value is one report. A second attempt returns
-- "already", not a new row.
CREATE UNIQUE INDEX IF NOT EXISTS idx_money_reports_one_per_reporter
  ON public.money_reports (target_value, reporter_key);

-- The public page reads one value at a time; this index already exists for the
-- summary, and the uniqueness index above serves the lookup as well.
