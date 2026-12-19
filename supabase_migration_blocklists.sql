-- ---------------------------------------------------------------------------
-- The blocklist layer, switched on
--
-- The ingest pipeline was built and then never given a source: threat_sources
-- was empty, so threat_entries stayed empty, so LISTED_BLOCKLIST never fired on
-- any scan. On the 438-row evaluation set that is 80 scam rows that a public
-- list already knows about, with no false positive measured on the 42 legit
-- hosts.
--
-- Nothing is fetched at scan time. A cron calls /api/v1/internal/ingest, which
-- pulls each enabled source into threat_entries; the scan reads that table.
-- A refresh that fails writes ok=false and a row in feed_alerts, and a table
-- whose last good run is older than the freshness window answers "stale", which
-- the verdict reports as unknown rather than safe.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

INSERT INTO public.threat_sources (name, url, kind, licence, commercial_use, enabled, notes)
VALUES
  ('openphish', 'https://openphish.com/feed.txt', 'urls',
   'OpenPhish free feed: personal and non-commercial use', 'forbidden', TRUE,
   'Full urls, refreshed continuously. Commercial use needs a licence.'),
  ('phishing_army', 'https://phishing.army/download/phishing_army_blocklist_extended.txt', 'domains',
   'Phishing Army aggregate: free, upstream terms vary', 'unconfirmed', TRUE,
   'Plain domains, one per line. Large: about 150k entries.'),
  ('spam404', 'https://raw.githubusercontent.com/Spam404/lists/master/main-blacklist.txt', 'domains',
   'Spam404 blacklist: free to use', 'unconfirmed', TRUE,
   'Plain domains, about 8k entries.')
ON CONFLICT (name) DO UPDATE SET
  url = EXCLUDED.url,
  kind = EXCLUDED.kind,
  enabled = EXCLUDED.enabled,
  notes = EXCLUDED.notes;
