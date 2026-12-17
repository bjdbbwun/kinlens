-- ---------------------------------------------------------------------------
-- Two more feeds, both of which permit commercial use in writing.
--
--   CERT Polska  - "The Warning List may be used by any user for any purpose,
--                  including commercial purposes, without any representation
--                  or warranty..." Attribution not required.
--                  https://cert.pl/en/warning-list/
--   PhishTank    - "the "Data" (as defined below) from the Site and the
--                  Service are available for commercial use without charge."
--                  Data includes what the API returns.
--                  https://phishtank.org/terms.php
--
-- PhishTank ships a CSV dump, so the kind column gains 'csv': the ingest reads
-- the url column and ignores the rest of the row.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

ALTER TABLE public.threat_sources DROP CONSTRAINT IF EXISTS threat_sources_kind_check;
ALTER TABLE public.threat_sources
    ADD CONSTRAINT threat_sources_kind_check CHECK (kind IN ('domains', 'urls', 'hosts', 'csv'));

INSERT INTO public.threat_sources (name, url, kind, licence, commercial_use, enabled, notes)
VALUES
    (
        'cert_polska',
        'https://hole.cert.pl/domains/v2/domains.txt',
        'domains',
        'CERT Polska Warning List data usage policy: any purpose, including commercial, no warranty, attribution not required',
        'allowed',
        TRUE,
        'Live phishing domains seen by CERT Polska. Refreshed continuously; the dump carries a Last-Modified within minutes.'
    ),
    (
        'phishtank',
        'https://data.phishtank.com/data/online-valid.csv',
        'csv',
        'PhishTank Terms of Use: Data, including the API, available for commercial use without charge; the work is CC BY-SA 2.5',
        'allowed',
        TRUE,
        'Verified phishing URLs. The dump redirects to a signed CDN link, so the fetch follows redirects.'
    )
ON CONFLICT (name) DO UPDATE
    SET url = EXCLUDED.url,
        kind = EXCLUDED.kind,
        licence = EXCLUDED.licence,
        commercial_use = EXCLUDED.commercial_use,
        enabled = EXCLUDED.enabled,
        notes = EXCLUDED.notes;
