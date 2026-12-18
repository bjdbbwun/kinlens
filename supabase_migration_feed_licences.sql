-- ---------------------------------------------------------------------------
-- What each threat feed's licence allows, and what that means for us.
--
-- These strings are shown in the owner dashboard next to the source, so they
-- state the licence and the decision in as few words as possible. The "off" in
-- front of the line is added by the dashboard, so it is not repeated here.
--
-- The rule this file records: in a paid product we use only data whose owner
-- grants commercial use. That rules out two shapes of feed.
--
--   1. A feed that forbids commercial use itself. OpenPhish forbids it without
--      prior written consent, and names product development and security
--      operations explicitly.
--   2. A feed that aggregates other people's data. An aggregator can only grant
--      rights over its own work: Phishing Army says so in as many words, and its
--      published list mixes sources including OpenPhish. Steven Black's file is
--      MIT for its build code, but it merges lists whose own terms are narrower
--      (someonewhocares.org permits copying and distribution for non-commercial
--      uses only). Neither feed carries per-entry attribution, so the rows that
--      come from a restricted source cannot be held back while keeping the rest.
--
-- Enabled now, both first-party publishers that expressly permit commercial use:
--   cert_polska  NASK's own Warning List: any purpose, including commercial
--   phishtank    OpenDNS's own data: available for commercial use without charge
--
-- Off, with the reason recorded on the row:
--   openphish      non-commercial use only
--   phishing_army  aggregator, includes OpenPhish, no per-entry attribution
--   stevenblack    aggregator, includes a non-commercial-only upstream list
--   spam404        no licence declared by the project
--   urlhaus        legacy file export retired 21 October 2026 (HTTP 410)
--
-- Switching a source off is not enough on its own: the scan path now filters
-- lookups to enabled sources, so a feed switched off stops producing verdicts
-- from the rows it had already written. Rows from a source that fails this rule
-- are deleted rather than left dormant.
-- ---------------------------------------------------------------------------

UPDATE public.threat_sources SET enabled = true,
  licence = 'CERT Polska Warning List: any purpose, including commercial, no warranty, attribution not required'
  WHERE name = 'cert_polska';

UPDATE public.threat_sources SET enabled = true,
  licence = 'PhishTank Terms of Use: Data, including the API, available for commercial use without charge; the work is CC BY-SA 2.5'
  WHERE name = 'phishtank';

UPDATE public.threat_sources SET enabled = false,
  licence = 'Non-commercial use only (openphish.com/terms.html)'
  WHERE name = 'openphish';

UPDATE public.threat_sources SET enabled = false,
  licence = 'Aggregator: its own terms add no restriction but grant no rights over upstream data, and its published list mixes sources including OpenPhish, which forbids commercial use without written consent. No per-entry attribution, so the OpenPhish-derived rows cannot be held back.'
  WHERE name = 'phishing_army';

UPDATE public.threat_sources SET enabled = false,
  licence = 'Aggregator: MIT covers its build code, not the data. One upstream list (someonewhocares.org) permits copying and distribution for non-commercial uses only, so the merged file carries that limit.'
  WHERE name = 'stevenblack';

UPDATE public.threat_sources SET enabled = false,
  licence = 'No licence declared by the project.'
  WHERE name = 'spam404';

UPDATE public.threat_sources SET enabled = false,
  licence = 'File export retired 21 Oct 2026 (410 Gone). Live lookups use the API when URLHAUS_AUTH_KEY is set.'
  WHERE name = 'urlhaus';

DELETE FROM public.threat_entries WHERE source IN ('phishing_army', 'stevenblack');
