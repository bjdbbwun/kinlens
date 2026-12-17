// ---------------------------------------------------------------------------
// Deterministic URL signals.
//
// Everything here is measured, not guessed: each function either returns a
// finding it actually observed or reports that the check could not run. There is
// no model in this path, and no signal is invented to fill a gap.
//
// Blocklists come from free, keyless feeds. Each feed is fetched on first use,
// cached, and fails soft: if a feed is down, that signal is simply absent and
// the scan still returns a verdict from the signals that did run.
// ---------------------------------------------------------------------------

export type SignalSeverity = "high" | "medium" | "low" | "info";

export interface Signal {
  code: string;
  severity: SignalSeverity;
  /** Values interpolated into the localized sentence, e.g. { brand: "PayPal" }. */
  params?: Record<string, string | number>;
}

export interface SignalReport {
  signals: Signal[];
  /**
   * "unknown" means the page itself could not be opened, so its content was
   * never checked. It is never reported as "safe".
   */
  verdict: "safe" | "suspicious" | "dangerous" | "unknown";
  riskScore: number | null;
  /** Which blocklist sources answered, and which did not. */
  sourcesChecked: string[];
  sourcesFailed: string[];
}

const FEED_TIMEOUT_MS = 4000;
const FEED_TTL_MS = 60 * 60 * 1000;
const PAGE_TIMEOUT_MS = 8000;
const MAX_PAGE_BYTES = 200_000;
const MAX_REDIRECTS = 5;
// Some hosters answer an unknown bot user agent with a challenge or a hang.
// This string still says who is asking.
const PAGE_USER_AGENT = "Mozilla/5.0 (compatible; sussbury-link-check/1.0; +https://sussbury.vercel.app)";

// Card fields, matched only against <input> and <form> markup. The previous
// pattern ran over the whole document, so every site carrying the standard
// <meta name="twitter:card"> tag was flagged as asking for card details.
const CARD_FIELD_PATTERN =
  /name\s*=\s*["'](card|cardnumber|card_number|card-number|ccnumber|cc_number|cc-number|cvv|cvv2|cvc|cvc2|creditcard|credit_card|credit-card)["']|autocomplete\s*=\s*["']cc-(number|name|exp|exp-month|exp-year|csc|type)["']/;

// Registry suffixes that take a second-level label, so the registrable domain
// of www.example.co.ma is example.co.ma and not co.ma.
const MULTI_LABEL_SUFFIXES = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "ltd.uk", "plc.uk",
  "com.ma", "co.ma", "net.ma", "org.ma", "ac.ma", "gov.ma", "press.ma",
  "com.br", "com.au", "co.nz", "co.za", "co.ke", "co.il", "co.in", "co.jp", "co.kr",
  "com.tr", "com.sa", "com.eg", "com.mx", "com.ar", "com.pt", "com.es", "com.fr",
  "com.de", "com.cn", "com.ua", "com.ng", "com.tn", "com.dz", "com.lb", "com.qa",
  "com.kw", "com.bh", "com.om", "com.jo", "com.sg", "com.my", "com.hk", "com.tw",
  "com.ph", "com.vn", "com.pk", "com.bd", "com.np", "com.lk", "com.co", "com.pe",
  "com.ve", "com.ec", "com.uy", "com.py", "com.bo", "com.do", "com.gt", "com.sv",
  "com.hn", "com.ni", "com.pa", "com.cr", "co.it", "co.at", "co.be", "co.ch",
  "co.pl", "com.pl", "com.ru", "com.gr", "com.cy", "com.mt",
]);

/** The domain a registrant controls: last two labels, or three under a suffix like co.ma. */
function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const labels = host.split(".");
  if (labels.length <= 2) return host;
  const lastTwo = labels.slice(-2).join(".");
  if (MULTI_LABEL_SUFFIXES.has(lastTwo)) return labels.slice(-3).join(".");
  return lastTwo;
}

interface Feed {
  name: string;
  url: string;
  kind: "urls" | "domains";
}

// Keyless, verified from the sandbox: OpenPhish's public feed, Phishing Army's
// aggregate and Spam404's domain list all answer without a key. abuse.ch moved
// its exports behind a free Auth-Key on 21 October 2026, so URLhaus is optional
// and only used when URLHAUS_AUTH_KEY is set.
const FEEDS: Feed[] = [
  { name: "openphish", url: "https://openphish.com/feed.txt", kind: "urls" },
  { name: "phishing_army", url: "https://phishing.army/download/phishing_army_blocklist_extended.txt", kind: "domains" },
  { name: "spam404", url: "https://raw.githubusercontent.com/Spam404/lists/master/main-blacklist.txt", kind: "domains" },
];

interface CacheEntry {
  urls: Set<string>;
  domains: Set<string>;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

function normalizeUrl(input: string): string | null {
  try {
    const parsed = new URL(input.trim());
    parsed.hash = "";
    const path = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${path}${parsed.search}`.toLowerCase();
  } catch {
    return null;
  }
}

async function fetchFeed(feed: Feed): Promise<CacheEntry> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
  try {
    const response = await fetch(feed.url, { signal: controller.signal, redirect: "follow" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();

    const urls = new Set<string>();
    const domains = new Set<string>();

    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || line.startsWith("//")) continue;

      if (feed.kind === "urls") {
        const normalized = normalizeUrl(line);
        if (normalized) {
          urls.add(normalized);
          try {
            domains.add(new URL(line).hostname.toLowerCase());
          } catch {
            /* ignore malformed line */
          }
        }
        continue;
      }

      // Domain lists sometimes carry a hosts-file prefix or a port.
      const domain = line.replace(/^0\.0\.0\.0\s+/, "").replace(/^127\.0\.0\.1\s+/, "")
        .split(/\s+/)[0].replace(/:\d+$/, "").toLowerCase();
      if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) domains.add(domain);
    }

    return { urls, domains, expiresAt: Date.now() + FEED_TTL_MS };
  } finally {
    clearTimeout(timer);
  }
}

async function getFeed(feed: Feed): Promise<CacheEntry | null> {
  const cached = cache.get(feed.name);
  if (cached && cached.expiresAt > Date.now()) return cached;
  try {
    const fresh = await fetchFeed(feed);
    cache.set(feed.name, fresh);
    return fresh;
  } catch (error: any) {
    console.warn(`[signals] blocklist ${feed.name} unavailable:`, error?.message || error);
    // Keep serving a stale copy rather than dropping the layer entirely.
    return cached && cached.expiresAt > 0 ? cached : null;
  }
}

function hostMatches(host: string, domainSet: Set<string>): string | null {
  if (domainSet.has(host)) return host;
  const labels = host.split(".");
  for (let i = 1; i < labels.length - 1; i++) {
    const parent = labels.slice(i).join(".");
    if (domainSet.has(parent)) return parent;
  }
  return null;
}

async function checkUrlhaus(url: string): Promise<{ listed: boolean; checked: boolean }> {
  const authKey = process.env.URLHAUS_AUTH_KEY?.trim();
  if (!authKey) return { listed: false, checked: false };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
  try {
    const response = await fetch("https://urlhaus-api.abuse.ch/v1/url/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Auth-Key": authKey },
      body: `url=${encodeURIComponent(url)}`,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload: any = await response.json();
    return { listed: payload?.query_status === "ok", checked: true };
  } catch (error: any) {
    console.warn("[signals] urlhaus lookup failed:", error?.message || error);
    return { listed: false, checked: false };
  } finally {
    clearTimeout(timer);
  }
}

// A small brand list is enough to catch the impersonation that matters here;
// a match only fires when the brand appears in the host of a different domain.
const BRANDS = ["paypal", "amazon", "apple", "microsoft", "netflix", "google", "facebook",
  "whatsapp", "instagram", "chase", "bankofamerica", "wellsfargo", "dhl", "fedex", "ups",
  "coinbase", "binance", "outlook", "icloud", "dropbox", "linkedin", "stripe", "revolut"];

const BRAND_HOSTS: Record<string, string[]> = {
  paypal: ["paypal.com"], amazon: ["amazon.com"], apple: ["apple.com"], microsoft: ["microsoft.com"],
  netflix: ["netflix.com"], google: ["google.com"], facebook: ["facebook.com"], whatsapp: ["whatsapp.com"],
  instagram: ["instagram.com"], chase: ["chase.com"], bankofamerica: ["bankofamerica.com"],
  wellsfargo: ["wellsfargo.com"], dhl: ["dhl.com"], fedex: ["fedex.com"], ups: ["ups.com"],
  coinbase: ["coinbase.com"], binance: ["binance.com"], outlook: ["outlook.com"], icloud: ["icloud.com"],
  dropbox: ["dropbox.com"], linkedin: ["linkedin.com"], stripe: ["stripe.com"], revolut: ["revolut.com"],
};

function typosquatBrand(host: string): string | null {
  const labels = host.split(".");
  const registrable = labels.slice(-2).join(".");
  for (const brand of BRANDS) {
    const official = BRAND_HOSTS[brand] ?? [];
    if (official.includes(registrable)) continue;
    // brand name inside the host, but not on the brand's own domain
    const condensed = host.replace(/[^a-z0-9]/g, "");
    if (condensed.includes(brand)) return brand;
    // one-character substitution/omission against the brand label
    for (const label of labels) {
      if (Math.abs(label.length - brand.length) <= 1 && editDistanceAtMostOne(label, brand)) return brand;
    }
  }
  return null;
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else { i++; j++; }
  }
  return true;
}

interface PageFacts {
  reached: boolean;
  finalUrl?: string;
  redirects: string[];
  crossDomainRedirect: boolean;
  tlsValid: boolean | null;
  passwordField: boolean;
  cardField: boolean;
  crossOriginForm: boolean;
}

async function inspectPage(url: string): Promise<PageFacts> {
  const facts: PageFacts = {
    reached: false, redirects: [], crossDomainRedirect: false, tlsValid: null,
    passwordField: false, cardField: false, crossOriginForm: false,
  };

  try {
    let current = url;
    for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
      const response = await fetchPage(current);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) break;
        const next = new URL(location, current).toString();
        facts.redirects.push(next);
        current = next;
        continue;
      }

      facts.reached = true;
      facts.finalUrl = current;
      facts.tlsValid = current.startsWith("https:") ? true : false;

      const contentType = response.headers.get("content-type") ?? "";
      if (contentType.includes("text/html")) {
        const body = (await response.text()).slice(0, MAX_PAGE_BYTES).toLowerCase();
        const inputTags = body.match(/<input\b[^>]*>/g) ?? [];
        const formTags = body.match(/<form\b[^>]*>/g) ?? [];
        facts.passwordField = inputTags.some((tag) => /type\s*=\s*["']?password/.test(tag));
        facts.cardField = [...inputTags, ...formTags].some((tag) => CARD_FIELD_PATTERN.test(tag));
        const formAction = body.match(/<form[^>]+action\s*=\s*["']([^"']+)["']/);
        if (formAction) {
          try {
            const actionHost = new URL(formAction[1], current).hostname.toLowerCase();
            facts.crossOriginForm = actionHost !== new URL(current).hostname.toLowerCase();
          } catch { /* ignore */ }
        }
      }
      break;
    }

    const originDomain = registrableDomain(new URL(url).hostname);
    facts.crossDomainRedirect = facts.redirects.some((redirect) => {
      try { return registrableDomain(new URL(redirect).hostname) !== originDomain; } catch { return false; }
    });
    return facts;
  } catch (error: any) {
    console.warn("[signals] page inspection failed:", error?.message || error);
    return facts;
  }
}

// One retry: a single slow hop on a cold function should not turn a reachable
// site into "could not be opened".
async function fetchPage(url: string): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
    try {
      return await fetch(url, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": PAGE_USER_AGENT,
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "Accept-Language": "fr,en;q=0.8",
        },
      });
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new Error("PAGE_FETCH_FAILED");
}

export interface AnalyzeOptions {
  /** Registration age in days, or null when RDAP could not answer. */
  domainAgeDays: number | null;
}

export async function analyzeUrlSignals(url: string, options: AnalyzeOptions): Promise<SignalReport> {
  const signals: Signal[] = [];
  const sourcesChecked: string[] = [];
  const sourcesFailed: string[] = [];

  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { signals: [{ code: "URL_INVALID", severity: "info" }], verdict: "suspicious", riskScore: 50, sourcesChecked, sourcesFailed };
  }

  // 1. Blocklists ---------------------------------------------------------
  const normalized = normalizeUrl(url);
  const feeds = await Promise.all(FEEDS.map(async (feed) => ({ feed, data: await getFeed(feed) })));

  for (const { feed, data } of feeds) {
    if (!data) { sourcesFailed.push(feed.name); continue; }
    sourcesChecked.push(feed.name);
    const exactHit = normalized ? data.urls.has(normalized) : false;
    const hostHit = hostMatches(host, data.domains);
    if (exactHit || hostHit) {
      signals.push({ code: "LISTED_BLOCKLIST", severity: "high", params: { source: feed.name } });
    }
  }

  const urlhaus = await checkUrlhaus(url);
  if (urlhaus.checked) {
    sourcesChecked.push("urlhaus");
    if (urlhaus.listed) signals.push({ code: "LISTED_BLOCKLIST", severity: "high", params: { source: "urlhaus" } });
  } else if (process.env.URLHAUS_AUTH_KEY?.trim()) {
    sourcesFailed.push("urlhaus");
  }

  // 2. Domain age --------------------------------------------------------
  if (options.domainAgeDays === null) {
    signals.push({ code: "DOMAIN_AGE_UNKNOWN", severity: "info" });
  } else if (options.domainAgeDays <= 7) {
    signals.push({ code: "DOMAIN_AGE_NEW", severity: "high", params: { days: options.domainAgeDays } });
  } else if (options.domainAgeDays <= 30) {
    signals.push({ code: "DOMAIN_AGE_YOUNG", severity: "medium", params: { days: options.domainAgeDays } });
  }

  // 3. Typosquatting -----------------------------------------------------
  const brand = typosquatBrand(host);
  if (brand) signals.push({ code: "BRAND_IMPERSONATION", severity: "high", params: { brand } });

  // 4. Redirects, TLS, page content --------------------------------------
  const page = await inspectPage(url);
  if (page.redirects.length >= 3) {
    signals.push({ code: "MANY_REDIRECTS", severity: "medium", params: { count: page.redirects.length } });
  }
  if (page.crossDomainRedirect) {
    signals.push({ code: "CROSS_DOMAIN_REDIRECT", severity: "medium", params: { count: page.redirects.length } });
  }
  if (page.tlsValid === false) {
    signals.push({ code: "NO_HTTPS", severity: "medium" });
  }
  if (page.passwordField) signals.push({ code: "PAGE_PASSWORD_FIELD", severity: "medium" });
  if (page.cardField) signals.push({ code: "PAGE_CARD_FIELD", severity: "high" });
  if (page.crossOriginForm) signals.push({ code: "PAGE_CROSS_ORIGIN_FORM", severity: "high" });
  if (!page.reached) signals.push({ code: "PAGE_UNREACHABLE", severity: "info" });

  // 5. Verdict -----------------------------------------------------------
  const weights: Record<SignalSeverity, number> = { high: 40, medium: 15, low: 5, info: 0 };
  let score = 0;
  for (const signal of signals) score += weights[signal.severity];
  score = Math.max(0, Math.min(100, score));

  const hasHigh = signals.some((signal) => signal.severity === "high");
  const hasMedium = signals.some((signal) => signal.severity === "medium");
  // A page that could not be opened was not checked. The checks that did run
  // found nothing, and that is not the same as safe.
  const verdict: SignalReport["verdict"] = hasHigh
    ? "dangerous"
    : hasMedium
      ? "suspicious"
      : page.reached
        ? "safe"
        : "unknown";

  if (signals.length === 0) signals.push({ code: "NO_SIGNALS", severity: "info" });

  const riskScore = verdict === "unknown" ? null : verdict === "safe" ? Math.min(score, 15) : score;
  return { signals, verdict, riskScore, sourcesChecked, sourcesFailed };
}
