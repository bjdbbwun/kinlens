// ---------------------------------------------------------------------------
// The offline copy, on the device.
//
// The app downloads one versioned Bloom filter and keeps it, so a link can be
// checked with no connection at all. Two rules decide what it may say:
//
//   a hit is dangerous, because the filter never contains a domain that is not
//   in the list it was built from;
//   a miss is NOT safe, because a filter can only say "not in this copy".
//
// The date on the copy travels with the verdict, so nobody mistakes an offline
// answer for a live check.
// ---------------------------------------------------------------------------

import { bloomHas, parseBloom, type BloomFilter } from './bloom.js';

const CACHE_NAME = 'sussbury-offline';
const FILTER_PATH = '/api/v1/threat-filter';
const META_KEY = 'sussbury:offline-copy';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface OfflineCopy {
  version: string;
  count: number;
  fetchedAt: number;
  bytes: number;
}

function readMeta(): OfflineCopy | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return null;
    const meta = JSON.parse(raw) as OfflineCopy;
    if (!meta || !meta.version || !meta.fetchedAt) return null;
    return meta;
  } catch {
    return null;
  }
}

function writeMeta(meta: OfflineCopy): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* storage blocked: the copy still works for this session */
  }
}

/** The copy's label for the screen: "18 Dec", from the version it carries. */
export function copyDateLabel(meta: OfflineCopy | null, language = 'English'): string {
  if (!meta) return '';
  const stamp = meta.version.length >= 10 ? meta.version : new Date(meta.fetchedAt).toISOString();
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return '';
  if (language === 'Arabic') {
    return date.toLocaleDateString('ar-MA-u-nu-latn', { day: 'numeric', month: 'long' });
  }
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function storedCopy(): OfflineCopy | null {
  return readMeta();
}

/**
 * Download the copy when there is none, or when the one on the device is a day
 * old. Failure is not fatal: the app keeps working, and the offline screen says
 * it has no copy rather than guessing.
 */
export async function refreshOfflineCopy(force = false): Promise<OfflineCopy | null> {
  const meta = readMeta();
  const fresh = meta && Date.now() - meta.fetchedAt < MAX_AGE_MS;
  if (fresh && !force) return meta;

  try {
    const response = await fetch(FILTER_PATH, { cache: 'no-store' });
    if (!response.ok) return meta;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const version = response.headers.get('X-Filter-Version') || new Date().toISOString().slice(0, 10);
    const count = Number(response.headers.get('X-Filter-Count') || 0);
    const next: OfflineCopy = { version, count, fetchedAt: Date.now(), bytes: bytes.length };
    const cache = await caches.open(CACHE_NAME);
    await cache.put(
      new Request(FILTER_PATH),
      new Response(bytes, { headers: { 'X-Filter-Version': version, 'X-Filter-Count': String(count) } }),
    );
    writeMeta(next);
    return next;
  } catch {
    return meta;
  }
}

async function loadBytes(): Promise<{ bytes: Uint8Array; meta: OfflineCopy | null } | null> {
  try {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(new Request(FILTER_PATH));
    if (!hit) return null;
    const bytes = new Uint8Array(await hit.arrayBuffer());
    return { bytes, meta: readMeta() };
  } catch {
    return null;
  }
}

let parsed: { filter: BloomFilter; meta: OfflineCopy | null } | null = null;

/** The filter held on the device, or null when there is no usable copy. */
export async function loadOfflineFilter(): Promise<{ filter: BloomFilter; meta: OfflineCopy | null } | null> {
  if (parsed) return parsed;
  const loaded = await loadBytes();
  if (!loaded) return null;
  const filter = parseBloom(loaded.bytes);
  if (!filter) return null;
  parsed = { filter, meta: loaded.meta };
  return parsed;
}

export type OfflineVerdict =
  | { state: 'hit'; copy: OfflineCopy | null }
  | { state: 'miss'; copy: OfflineCopy | null }
  | { state: 'no-copy' };

/**
 * What the device can say about a host with no connection. Never "safe".
 */
export async function checkOffline(host: string): Promise<OfflineVerdict> {
  const loaded = await loadOfflineFilter();
  if (!loaded) return { state: 'no-copy' };
  const listed = bloomHas(loaded.filter, host);
  return listed
    ? { state: 'hit', copy: loaded.meta }
    : { state: 'miss', copy: loaded.meta };
}
