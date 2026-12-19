// ---------------------------------------------------------------------------
// Reading a phone number or a bank account the way people actually type them.
//
// The point of this file is that five written forms of the same number land on
// one stored value. A report is filed against the normalised form, and a lookup
// normalises what the person typed before it looks, so "06 12 34 56 78",
// "+212612345678", "00212612345678" and "0612345678" are one row, not four.
//
// Nothing here decides whether anything is a scam. It only says what the value
// is and what its canonical spelling is.
// ---------------------------------------------------------------------------

export type MoneyTargetKind = 'phone' | 'account' | 'link';

export interface MoneyTarget {
  kind: MoneyTargetKind;
  /** The canonical form a report is stored against. */
  value: string;
}

/** Everything people put between digits, and the Arabic-Indic ones too. */
const SEPARATORS = /[\s\-().\u00a0\u202f]/g;
const ARABIC_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g;

function toLatinDigits(input: string): string {
  return input.replace(ARABIC_DIGITS, (char) => {
    const code = char.charCodeAt(0);
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

function strip(input: string): string {
  return toLatinDigits(input).replace(SEPARATORS, '').trim();
}

/**
 * Moroccan numbers in international form: +212 followed by nine digits, the
 * first of which is 5 (landline), 6 or 7 (mobile). Also accepts the national
 * form with a leading zero, and the 00212 dialling prefix.
 */
function normalisePhone(raw: string): string | null {
  const value = strip(raw);
  if (!value) return null;

  let digits = value;
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00212')) digits = digits.slice(2);
  if (digits.startsWith('212') && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (!/^0[5-7]\d{8}$/.test(digits)) return null;
  return `+212${digits.slice(1)}`;
}

/**
 * A RIB is 24 digits. A Moroccan IBAN is MA plus 26 characters, of which 24
 * are the RIB, so both spellings collapse to the same 24-digit value.
 */
function normaliseAccount(raw: string): string | null {
  const value = strip(raw).toUpperCase();
  if (!value) return null;

  if (value.startsWith('MA')) {
    const rest = value.slice(2);
    if (!/^\d{26}$/.test(rest)) return null;
    // Two check digits, then the 24-digit RIB.
    return rest.slice(2);
  }
  if (/^\d{24}$/.test(value)) return value;
  return null;
}

/**
 * A link, spelled one way. The host is lowercased and stripped of www, a
 * trailing slash is dropped, and the query is kept: two people reporting the
 * same page must land on the same row, and a page with a different query is a
 * different page.
 */
// Parameters that track the click, not the page. Two people reporting the same
// scam link from two feeds must land on one row; keeping utm_* would split the
// only data this product exists to collect.
const TRACKING_PREFIX = /^(utm_|pk_|mtm_|hsa_|_hs|vero_)/i;
const TRACKING_KEYS = new Set([
  'fbclid', 'gclid', 'gbraid', 'wbraid', 'msclkid', 'yclid', 'dclid', 'twclid',
  'igshid', 'mc_cid', 'mc_eid', '_ga', '_gl', 's_cid', 'spm', 'scid', 'cmpid',
]);

function cleanSearch(params: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const [key, value] of params) {
    if (TRACKING_PREFIX.test(key) || TRACKING_KEYS.has(key.toLowerCase())) continue;
    kept.append(key, value);
  }
  const search = kept.toString();
  return search ? `?${search}` : '';
}

function normaliseLink(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^(https?:\/\/|www\.)/i.test(trimmed)) return null;
  try {
    const parsed = new URL(/^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host.includes('.')) return null;
    const path = parsed.pathname.replace(/\/+$/, '');
    return `https://${host}${path}${cleanSearch(parsed.searchParams)}`;
  } catch {
    return null;
  }
}

/** What the person typed, or null when it is neither a phone, an account nor a link. */
export function readMoneyTarget(raw: string): MoneyTarget | null {
  if (!raw || typeof raw !== 'string') return null;
  const phone = normalisePhone(raw);
  if (phone) return { kind: 'phone', value: phone };
  const account = normaliseAccount(raw);
  if (account) return { kind: 'account', value: account };
  const link = normaliseLink(raw);
  if (link) return { kind: 'link', value: link };
  return null;
}

/** True when the input looks like a phone or an account rather than a link. */
export function looksLikeMoneyTarget(raw: string): boolean {
  const value = strip(raw ?? '');
  if (!value) return false;
  if (/^(https?:|www\.)/i.test(raw.trim())) return false;
  if (/[a-z]/i.test(value.replace(/^MA/i, ''))) return false;
  const digits = value.replace(/^\+/, '').replace(/^MA/i, '');
  return /^\d{9,}$/.test(digits);
}

/** "06 12 34 56 78" -> "+212 612 345 678" for showing back to the person. */
export function formatMoneyTarget(target: MoneyTarget): string {
  if (target.kind === 'link') return target.value;
  if (target.kind === 'phone') {
    const digits = target.value.replace('+212', '');
    return `+212 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  const value = target.value;
  return `${value.slice(0, 3)} ${value.slice(3, 6)} ${value.slice(6, 10)} ${value.slice(10, 14)} ${value.slice(14, 18)} ${value.slice(18, 22)} ${value.slice(22)}`.trim();
}

/** The fixed list of reasons a report can carry. */
export const REPORT_REASONS = [
  'asked_money',
  'fake_seller',
  'fake_buyer',
  'fake_job',
  'family_emergency',
  'other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export function isReportReason(value: string): value is ReportReason {
  return (REPORT_REASONS as readonly string[]).includes(value);
}

/** How many reports one person may file in a day. */
export const MAX_REPORTS_PER_DAY = 3;

/** The rate limit, as a pure decision so it can be tested without a server. */
export function canFileReport(recentCount: number): boolean {
  return Number.isFinite(recentCount) && recentCount >= 0 && recentCount < MAX_REPORTS_PER_DAY;
}
