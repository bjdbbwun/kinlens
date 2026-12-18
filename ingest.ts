// Ingest of threat data Sussbury stores itself.
//
// Every function here is pure or takes its dependencies as arguments, so the
// parsing and the stale-table decision can be tested without a database and
// without the internet.

export interface ThreatSource {
  name: string;
  url: string;
  kind: 'domains' | 'urls' | 'hosts' | 'csv';
}

export interface ThreatEntry {
  entry: string;
  host: string;
}

/** Longer than this, a url is keyed by its host instead: see parseUrlLine. */
export const MAX_ENTRY_LENGTH = 1800;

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
    const entry = `${url.protocol}//${host}${path}${url.search}`.toLowerCase();
    // The unique key on (source, kind, entry) is a btree, which refuses a row
    // wider than 2704 bytes. A handful of feeds carry absurdly long urls. Those
    // are dropped: keying them by host made one reported page condemn the whole
    // host, which is how a phishtank entry for a google.com/amp link turned
    // google.com itself into a known-bad domain.
    if (entry.length > MAX_ENTRY_LENGTH) return null;
    return { entry, host };
  } catch {
    return null;
  }
}

/**
 * One CSV row, as fields. Quoted fields may contain commas and doubled quotes.
 * Rows are read line by line, which holds for the dumps Sussbury pulls: a
 * record that wrapped inside a quoted field would be dropped rather than
 * misread.
 */
export function parseCsvRow(line: string): string[] {
  const fields: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      fields.push(field);
      field = '';
    } else field += char;
  }

  fields.push(field);
  return fields;
}

/**
 * Turns a feed body into entries. Comments, blanks and junk lines are dropped
 * rather than guessed at, so a broken feed produces fewer entries, never wrong
 * ones.
 */
export function parseFeed(kind: ThreatSource['kind'], body: string): ThreatEntry[] {
  const seen = new Set<string>();
  const entries: ThreatEntry[] = [];
  let urlColumn: number | null = null;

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

    if (kind === 'csv') {
      const row = parseCsvRow(line);
      if (!urlColumn) {
        // The first row is the header. Without a url column the dump is not
        // the shape this source was added for, so it yields nothing and the
        // run is recorded as a failure instead of a quiet zero.
        const index = row.findIndex((field) => field.trim().toLowerCase() === 'url');
        if (index < 0) return [];
        urlColumn = index;
        continue;
      }
      const parsed = parseUrlLine((row[urlColumn] ?? '').trim());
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
