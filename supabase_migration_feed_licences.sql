-- ---------------------------------------------------------------------------
-- What each threat feed's licence allows, and what that means for us.
--
-- These strings are shown in the owner dashboard next to the source, so they
-- have to state the licence and the decision in as few words as possible. The
-- "off" in front of the line is added by the dashboard, so it is not repeated
-- here.
--
-- Current state (18 December 2026):
--   cert_polska    on   data usage policy allows any purpose, no attribution
--   phishtank      on   free for commercial use with attribution
--   stevenblack    on   MIT
--   phishing_army  on   MIT
--   openphish      off  non-commercial use only
--   spam404        off  no licence declared by the project
--   urlhaus        off  legacy file export retired 21 October 2026 (HTTP 410)
-- ---------------------------------------------------------------------------

UPDATE public.threat_sources
SET licence = 'Non-commercial use only (openphish.com/terms.html)'
WHERE name = 'openphish';
