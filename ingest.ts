// Ingest of threat data Sussbury stores itself.
//
// Every function here is pure or takes its dependencies as arguments, so the
// parsing and the stale-table decision can be tested without a database and
// without the internet.

export interface ThreatSource {
  name: string;
  url: string;
  kind: 'domains' | 'urls' | 'hosts';
}

export interface ThreatEntry {
  entry: string;
  host: string;
}

/** A hosts-format line, e.g. "0.0.0.0 ads.example.com" or "127.0.0.1 example.com". */
function parseHostsLine(line: string): string | null {
  const withoutComment = line.split('#')[0].trim();
  if (!withoutComment) return null;
  const parts = withoutComment.split(/\s+/);
  if (parts.length < 2) return null;
  const host = parts[1].toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || host === 'localhost.localdomain' || host === 'broadcasthost') return null;
  if (!host.includes('.')) return null;
  if (host === '0.0.0.0' || host === '127.0.0.1' || host === '::1') return null;
  return host;
}

/** A URL line, reduced to a stable key and its host. */
function parseUrlLine(line: string): ThreatEntry | null {
  try {
    const url = new URL(line);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    if (!host.includes('.')) return null;
    url.hash = '';
    const path = url.pathname.replace(/\/+$/, '');
    return { entry: `${url.protocol}//${host}${path}${url.search}`.toLowerCase(), host };
  } catch {
    return null;
  }
}

/**
 * Turns a feed body into entries. Comments, blanks and junk lines are dropped
 * rather than guessed at, so a broken feed produces fewer entries, never wrong
 * ones.
 */
export function parseFeed(kind: ThreatSource['kind'], body: string): ThreatEntry[] {
  const seen = new Set<string>();
  const entries: ThreatEntry[] = [];

  for (const rawLine of body.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    if (kind === 'hosts') {
      const host = parseHostsLine(line);
      if (!host || seen.has(host)) continue;
      seen.add(host);
      entries.push({ entry: host, host });
      continue;
    }

    if (kind === 'urls') {
      const parsed = parseUrlLine(line);
      if (!parsed || seen.has(parsed.entry)) continue;
      seen.add(parsed.entry);
      entries.push(parsed);
      continue;
    }

    // domains: a bare hostname per line, sometimes with a leading "*." or ".".
    const host = line.replace(/^\*?\./, '').toLowerCase().replace(/\.$/, '');
    if (!host.includes('.') || /\s/.test(host) || seen.has(host)) continue;
    seen.add(host);
    entries.push({ entry: host, host });
  }

  return entries;
}

export interface ThreatLookup {
  /** hit: the host is listed. clean: the table answered and did not list it. stale: no recent successful pull. unavailable: the table could not be read. */
  status: 'hit' | 'clean' | 'stale' | 'unavailable';
  source?: string;
}

/** A table older than this is not trusted, and the scanner says so. */
export const THREAT_TABLE_MAX_AGE_HOURS = 36;

export function isThreatTableStale(lastSuccessfulRunIso: string | null | undefined, now = Date.now()): boolean {
  if (!lastSuccessfulRunIso) return true;
  const last = Date.parse(lastSuccessfulRunIso);
  if (Number.isNaN(last)) return true;
  return now - last > THREAT_TABLE_MAX_AGE_HOURS * 3600 * 1000;
}

/** Cloudflare's DNS-over-HTTPS answer, reduced to "does this name exist". */
export function parseDohAnswer(payload: unknown): 'resolves' | 'no-record' | 'unknown' {
  const data = payload as { Status?: number; Answer?: unknown[] } | null;
  if (!data || typeof data.Status !== 'number') return 'unknown';
  if (data.Status === 3) return 'no-record'; // NXDOMAIN
  if (data.Status === 0) return Array.isArray(data.Answer) && data.Answer.length > 0 ? 'resolves' : 'no-record';
  return 'unknown';
}
