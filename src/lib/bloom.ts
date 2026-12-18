// ---------------------------------------------------------------------------
// A compact copy of the known-bad set.
//
// 264k hostnames as text is about 5 MB, which is too much to hand a phone that
// is already on a weak connection. A Bloom filter answers "is this host in the
// set" in a few hundred kilobytes, with one caveat that shapes the whole
// offline design: it can say yes for something that is not there, but it can
// never say no for something that is. That is the safe direction for a bad-list,
// and it is why a miss offline is reported as "not in the copy", never "safe".
//
// The hashing is plain FNV-1a plus a second seed, not a cryptographic hash:
// both ends must compute the same bits, the client has no reason to run async
// WebCrypto for this, and a collision only ever produces a false hit.
// ---------------------------------------------------------------------------

export interface BloomParams {
  /** Number of bits in the filter. */
  m: number;
  /** Number of hash probes per key. */
  k: number;
  /** How many keys were inserted. */
  count: number;
}

export interface BloomFilter extends BloomParams {
  bits: Uint8Array;
}

const MAGIC = 'SUSSBLOOM1';

/** Optimal size and probe count for n keys at false-positive rate p. */
export function bloomParams(count: number, falsePositiveRate = 0.01): { m: number; k: number } {
  const n = Math.max(1, count);
  const p = Math.min(0.5, Math.max(0.0001, falsePositiveRate));
  const m = Math.ceil((-n * Math.log(p)) / (Math.LN2 * Math.LN2));
  const k = Math.max(1, Math.round((m / n) * Math.LN2));
  return { m, k };
}

function fnv1a(value: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Two independent 32-bit hashes; the probes are derived from them. */
export function hashPair(value: string): [number, number] {
  const h1 = fnv1a(value);
  const h2 = fnv1a(value, 0x9e3779b1) | 1; // odd, so the stride always moves
  return [h1, h2];
}

function probeIndexes(value: string, m: number, k: number): number[] {
  const [h1, h2] = hashPair(value);
  const indexes: number[] = [];
  for (let i = 0; i < k; i++) {
    indexes.push(((h1 + Math.imul(i, h2)) >>> 0) % m);
  }
  return indexes;
}

/**
 * The key a host is stored under. Lower case, no trailing dot, and no leading
 * "www." so the copy matches the same way the server's lookup does.
 */
export function bloomKey(host: string): string {
  return (host || '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '');
}

export function buildBloom(keys: Iterable<string>, falsePositiveRate = 0.01): BloomFilter {
  const list = [...keys].map(bloomKey).filter(Boolean);
  const { m, k } = bloomParams(list.length, falsePositiveRate);
  const bits = new Uint8Array(Math.ceil(m / 8));
  for (const key of list) {
    for (const index of probeIndexes(key, m, k)) {
      bits[index >> 3] |= 1 << (index & 7);
    }
  }
  return { m, k, count: list.length, bits };
}

export function bloomHas(filter: BloomFilter, host: string): boolean {
  const key = bloomKey(host);
  if (!key) return false;
  for (const index of probeIndexes(key, filter.m, filter.k)) {
    if ((filter.bits[index >> 3] & (1 << (index & 7))) === 0) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Wire format: magic, then a small JSON header, then the bitset. The header is
// length-prefixed so a reader never has to guess where it ends.
// ---------------------------------------------------------------------------

export function serializeBloom(filter: BloomFilter): Uint8Array {
  const header = new TextEncoder().encode(
    JSON.stringify({ m: filter.m, k: filter.k, count: filter.count }),
  );
  const headerLength = 4;
  const prefix = new TextEncoder().encode(MAGIC); // 10 bytes
  const out = new Uint8Array(prefix.length + headerLength + header.length + filter.bits.length);
  out.set(prefix, 0);
  new DataView(out.buffer).setUint32(prefix.length, header.length, true);
  out.set(header, prefix.length + headerLength);
  out.set(filter.bits, prefix.length + headerLength + header.length);
  return out;
}

export function parseBloom(bytes: Uint8Array): BloomFilter | null {
  const prefix = new TextDecoder().decode(bytes.subarray(0, MAGIC.length));
  if (prefix !== MAGIC) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLength = view.getUint32(MAGIC.length, true);
  const headerStart = MAGIC.length + 4;
  const headerEnd = headerStart + headerLength;
  if (headerEnd > bytes.length) return null;
  let header: BloomParams;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(headerStart, headerEnd)));
  } catch {
    return null;
  }
  if (!header || !Number.isFinite(header.m) || !Number.isFinite(header.k)) return null;
  const bits = bytes.subarray(headerEnd);
  if (bits.length < Math.ceil(header.m / 8)) return null;
  return { m: header.m, k: header.k, count: header.count ?? 0, bits };
}
