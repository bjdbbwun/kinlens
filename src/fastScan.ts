/**
 * Sussbury - FastScan (Layers 1 + 2 - Instant Scan)
 * Core client/server-side logic for ultra-fast, lightweight heuristics.
 * Domain registration age is the one signal that is measured, not estimated:
 * it comes from the server's RDAP lookup (see lookupDomainAge below).
 */

export interface FastScanResult {
  isSafe: boolean;
  score: number;
  reasons: string[];
  suggestions: string;
  /** Registration age signal, when the server could measure it. */
  domainAge?: DomainAgeLookup | null;
}

// 1. Dangerous free TLDs list
export const FREE_TLDS = [
  '.tk', '.ml', '.ga', '.cf', '.top', '.xyz', '.live', '.date',
  '.click', '.download', '.bid', '.men', '.loan', '.work', '.country'
];

// 2. Top 30 brands with common typo variations
export const BRAND_TYPOS: { [brand: string]: string[] } = {
  Amazon: ['amaz0n', 'amazoon', 'amazom', 'amzon'],
  PayPal: ['paypa1', 'pay-pal', 'paypall', 'paypel'],
  Google: ['go0gle', 'googel', 'g00gle', 'goog1e'],
  Facebook: ['facebo0k', 'facebok', 'faceb00k'],
  Microsoft: ['micr0soft', 'micros0ft', 'microsoftt'],
  Apple: ['app1e', 'appple', 'appie', 'apple-verify', 'apple-security'],
  DHL: ['dhl-express', 'dhl.com-security', 'dh1'],
  FedEx: ['fed-ex', 'fedexx', 'fed3x'],
  Netflix: ['netfl1x', 'netfiix', 'netflixx'],
  'Bank of America': ['bankofamerica-verify', 'boa-login'],
  Chase: ['chase-bank', 'chaseonline'],
  'Wells Fargo': ['wellsfargo-verify'],
  eBay: ['ebay-verify', 'ebaylogin'],
  Instagram: ['instagram-verify', 'insta-login'],
  LinkedIn: ['linkedin-verify', 'linkedin-secure'],
  Dropbox: ['dropbox-login', 'dropbox-verify'],
  Adobe: ['adobe-login', 'adobe-verify'],
  WhatsApp: ['whatsapp-login', 'whatsapp-web'],
  Twitter: ['tw1tter', 'twitter-login', 'twittr'],
  Yahoo: ['yaho0', 'yahoo-login', 'yah00'],
  Outlook: ['outlo0k', 'outlook-verify', 'outl00k'],
  Steam: ['steampowered-login', 'steam-secure', 'steem'],
  Coinbase: ['co1nbase', 'coinbase-verify', 'coinbese'],
  Binance: ['b1nance', 'binance-secure', 'binanve'],
  Discord: ['d1scord', 'disc0rd', 'discrod'],
  Zoom: ['zo0m', 'zoom-us', 'zooom'],
  Stripe: ['str1pe', 'stripe-payment', 'stripp'],
  Salesforce: ['salesf0rce', 'salesforce-login', 'salesfoces'],
  Target: ['tarrget', 'target-save', 'targett'],
  Walmart: ['wal-mart', 'walmrt', 'walmart-login']
};

// 3. Suspicious keywords list categorized
export const SUSPICIOUS_KEYWORDS = [
  // Urgent keywords
  'verify', 'confirm', 'update', 'suspend', 'deactivate', 'unusual', 'activity', 
  'security', 'alert', 'warning', 'urgent', 'immediately', 'within 24h',
  // Sensitive keywords
  'login', 'signin', 'password', 'credential', 'banking', 'billing', 'ssn', 
  'bitcoin', 'wallet', 'credit card', 'debit card', 'cvv', 'paypal', 'amazon', 'apple id'
];

/**
 * Extracts and cleans the primary hostname/domain from a URL string.
 */
export function extractDomain(url: string): string {
  try {
    let cleanUrl = url.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = 'http://' + cleanUrl;
    }
    const parsed = new URL(cleanUrl);
    return parsed.hostname.toLowerCase();
  } catch (e) {
    // Fallback extraction regex
    const match = url.match(/^(?:https?:\/\/)?(?:www\.)?([^\/\s\?#:]+)/i);
    return match ? match[1].toLowerCase() : url.toLowerCase().trim();
  }
}

/**
 * Checks if the domain ends with a dangerous free TLD.
 */
export function checkFreeTLD(url: string): boolean {
  const domain = extractDomain(url);
  return FREE_TLDS.some(tld => domain.endsWith(tld));
}

/**
 * Checks if the domain is trying to impersonate a protected brand.
 */
export function checkTypoSquatting(url: string): { isTypo: boolean; brand?: string } {
  const domain = extractDomain(url);
  for (const [brand, typos] of Object.entries(BRAND_TYPOS)) {
    for (const typo of typos) {
      if (domain.includes(typo.toLowerCase())) {
        return { isTypo: true, brand };
      }
    }
  }
  return { isTypo: false };
}

/**
 * Retrieves list of detected suspicious keywords from URL.
 */
export function checkSuspiciousKeywords(url: string): string[] {
  const lowerUrl = url.toLowerCase();
  return SUSPICIOUS_KEYWORDS.filter(keyword => lowerUrl.includes(keyword.toLowerCase()));
}

/**
 * Checks if the absolute length of URL exceeds limits.
 */
export function checkUrlLength(url: string): boolean {
  return url.length > 150;
}

/**
 * Checks if the URL contains the classic "@" domain masking trick.
 */
export function checkAtSymbol(url: string): boolean {
  return url.includes('@');
}

/**
 * Checks if the URL contains more than 10 digit characters.
 */
export function checkManyNumbers(url: string): boolean {
  const digits = url.match(/\d/g);
  return digits ? digits.length > 10 : false;
}

/**
 * Domain registration age, asked from the server.
 *
 * The server does a real RDAP lookup (with a timeout and a cache) and answers
 * with either a measured age or status "unknown". This function never invents a
 * number: if the lookup fails the age is simply unknown and fastScan does not
 * score it.
 */
export interface DomainAgeLookup {
  status: 'known' | 'unknown';
  domain: string;
  ageDays?: number;
  registeredAt?: string;
  source?: string;
  reason?: string;
}

const domainAgeCache = new Map<string, { value: DomainAgeLookup; expiresAt: number }>();
const DOMAIN_AGE_HIT_TTL_MS = 24 * 60 * 60 * 1000;
const DOMAIN_AGE_MISS_TTL_MS = 60 * 60 * 1000;

export async function lookupDomainAge(url: string): Promise<DomainAgeLookup | null> {
  const domain = extractDomain(url);
  if (!domain) return null;

  const cached = domainAgeCache.get(domain);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  try {
    const response = await fetch(`/api/v1/domain-age?domain=${encodeURIComponent(domain)}`);
    if (!response.ok) {
      throw new Error(`Domain age lookup failed with HTTP ${response.status}`);
    }

    const payload = await response.json();
    const value: DomainAgeLookup = {
      status: payload?.status === 'known' ? 'known' : 'unknown',
      domain,
      ageDays: typeof payload?.ageDays === 'number' ? payload.ageDays : undefined,
      registeredAt: payload?.registeredAt,
      source: payload?.source,
      reason: payload?.reason,
    };

    domainAgeCache.set(domain, {
      value,
      expiresAt: Date.now() + (value.status === 'known' ? DOMAIN_AGE_HIT_TTL_MS : DOMAIN_AGE_MISS_TTL_MS),
    });
    return value;
  } catch (error: any) {
    const value: DomainAgeLookup = {
      status: 'unknown',
      domain,
      reason: error?.message || 'Domain age lookup unavailable',
    };
    domainAgeCache.set(domain, { value, expiresAt: Date.now() + 5 * 60 * 1000 });
    return value;
  }
}

/**
 * Executes Layers 1 + 2: Instant scan heuristics to detect potential phishing/spoofing.
 */
export async function fastScan(url: string): Promise<FastScanResult> {
  const reasons: string[] = [];
  let score = 100;

  try {
    // Layer 1 Check: TLD Reputation
    if (checkFreeTLD(url)) {
      score -= 35;
      const domain = extractDomain(url);
      const tld = domain.substring(domain.lastIndexOf('.'));
      reasons.push(`Uses dangerous free TLD: ${tld} (commonly associated with spam/malware)`);
    }

    // Layer 1 Check: Brand Typosquatting
    const typoCheck = checkTypoSquatting(url);
    if (typoCheck.isTypo && typoCheck.brand) {
      score -= 45;
      reasons.push(`Impersonates official brand: ${typoCheck.brand} via typosquatting`);
    }

    // Layer 2 Check: Suspicious Structural Components
    const matchedKeywords = checkSuspiciousKeywords(url);
    if (matchedKeywords.length > 0) {
      const deduction = matchedKeywords.length * 5;
      score -= deduction;
      reasons.push(`Contains high-risk terms in URL: ${matchedKeywords.join(', ')} (Deduction: -${deduction})`);
    }

    if (checkUrlLength(url)) {
      score -= 10;
      reasons.push('Highly suspicious URL path length (> 150 characters)');
    }

    if (checkAtSymbol(url)) {
      score -= 25;
      reasons.push('Uses user-info delimiter "@" to mask the destination domain');
    }

    if (checkManyNumbers(url)) {
      score -= 10;
      reasons.push('URL contains an unusually high density of numbers (> 10 digits)');
    }

    // Layer 2 Check: Domain registration age (real RDAP data, or unknown)
    const domainAge = await lookupDomainAge(url);
    if (domainAge && domainAge.status === 'known' && typeof domainAge.ageDays === 'number') {
      if (domainAge.ageDays < 7) {
        score -= 30;
        reasons.push(`Domain registered ${domainAge.ageDays} day(s) ago (RDAP)`);
      } else if (domainAge.ageDays < 30) {
        score -= 15;
        reasons.push(`Domain registered ${domainAge.ageDays} day(s) ago, under 30 days (RDAP)`);
      }
    } else if (domainAge) {
      reasons.push('Domain registration date could not be verified (RDAP lookup unavailable), so age was not scored');
    }

    // Standardize & Clamp Score
    score = Math.max(0, Math.min(100, score));
    const isSafe = score >= 60;

    // General user instructions / actionable suggestions
    let suggestions = '';
    if (score >= 90) {
      suggestions = 'This link appears safe and highly reputable. Still, exercise general vigilance when logging in.';
    } else if (score >= 60) {
      suggestions = 'Low to moderate risk detected. Exercise extra caution before filling out personal credentials or financial details.';
    } else if (score >= 30) {
      suggestions = 'Warning: Significant technical anomalies detected. Do not click links inside unverified messaging threads.';
    } else {
      suggestions = 'CRITICAL ALERT: This link displays strong signatures of a coordinated phishing attack structure. Close immediately.';
    }

    return {
      isSafe,
      score,
      reasons,
      suggestions,
      domainAge
    };
  } catch (error: any) {
    console.error("Critical error in fastScan protocol:", error);
    return {
      isSafe: false,
      score: 50,
      reasons: [`Scan failed to execute completely: ${error.message || 'unknown error'}`],
      suggestions: 'Unable to fully audit link safety. Avoid inputting confidential details on the destination.'
    };
  }
}
