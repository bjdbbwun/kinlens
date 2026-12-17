-- ---------------------------------------------------------------------------
-- Threat data Sussbury collects itself
--
-- The scanner used to query four public feeds on every scan. Two of those
-- feeds forbid commercial use (OpenPhish) or have no licence at all (spam404),
-- and abuse.ch requires a paid subscription for commercial use, so the live
-- queries are gone. What replaces them:
--
--   threat_sources  - the registry. Adding a feed is a row, not a code change.
--                     A source is only enabled once its terms allow commercial
--                     use; the licence is recorded next to it.
--   threat_entries  - one row per listed host or URL, with first_seen and
--                     last_seen so a re-pull updates rather than duplicates.
--   threat_feed_runs- one row per pull attempt, so a failed pull is visible
--                     instead of silently leaving stale data behind.
--
-- Safe to re-run.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.threat_sources (
    name TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('domains', 'urls', 'hosts')),
    licence TEXT NOT NULL,
    commercial_use TEXT NOT NULL CHECK (commercial_use IN ('allowed', 'forbidden', 'unconfirmed')),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.threat_entries (
    id BIGSERIAL PRIMARY KEY,
    source TEXT NOT NULL,
    kind TEXT NOT NULL,
    entry TEXT NOT NULL,
    host TEXT NOT NULL,
    first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (source, kind, entry)
);

CREATE INDEX IF NOT EXISTS idx_threat_entries_host ON public.threat_entries (host);
CREATE INDEX IF NOT EXISTS idx_threat_entries_entry ON public.threat_entries (entry);

CREATE TABLE IF NOT EXISTS public.threat_feed_runs (
    id BIGSERIAL PRIMARY KEY,
    source TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    ok BOOLEAN NOT NULL DEFAULT FALSE,
    fetched INTEGER NOT NULL DEFAULT 0,
    written INTEGER NOT NULL DEFAULT 0,
    error TEXT
);

CREATE INDEX IF NOT EXISTS idx_threat_feed_runs_source ON public.threat_feed_runs (source, started_at DESC);

-- Sources and the state of their terms. Nothing is enabled that has not been
-- read and found to permit commercial use.
INSERT INTO public.threat_sources (name, url, kind, licence, commercial_use, enabled, notes)
VALUES
    ('stevenblack', 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts', 'hosts', 'MIT', 'allowed', TRUE,
     'MIT-licensed compilation. Aggregates adware, tracking, malware and phishing hosts, so the wording shown to a user says "known bad domains", not "phishing".'),
    ('openphish', 'https://openphish.com/feed.txt', 'urls', 'Proprietary terms', 'forbidden', FALSE,
     'Terms of Use forbid any commercial use, explicitly including detection and customer protection, without prior written consent.'),
    ('spam404', 'https://raw.githubusercontent.com/Spam404/lists/master/main-blacklist.txt', 'domains', 'None', 'forbidden', FALSE,
     'No licence file in the repository: default copyright, no grant of any kind.'),
    ('phishing_army', 'https://phishing.army/download/phishing_army_blocklist_extended.txt', 'domains', 'Unknown', 'unconfirmed', FALSE,
     'Site has a Usage & licensing section that could not be read; no repository licence found. Stays off until confirmed.'),
    ('urlhaus', 'https://urlhaus.abuse.ch/downloads/text/', 'urls', 'abuse.ch terms', 'forbidden', FALSE,
     'Free only under non-commercial fair use; commercial use may require a paid Spamhaus subscription.')
ON CONFLICT (name) DO NOTHING;
