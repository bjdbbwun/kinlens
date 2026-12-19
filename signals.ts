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

import { lookup } from "node:dns/promises";
import { connect as tlsConnect } from "node:tls";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { moroccanBrandInHost, moroccanBrandInTitle } from "./moroccan-brands.js";
import { GOVERNMENT_BRANDS, isGovernmentBrand } from "./src/lib/government-brands.js";
import { isVerifiedBrandDomain } from "./src/lib/verified-brand-domains.js";
import { detectProofAsk } from "./src/lib/proof-asks.js";
import { detectWalletAddresses, detectWalletDemand, firstWalletAddress } from "./src/lib/wallet.js";

export type SignalSeverity = "proof" | "high" | "medium" | "low" | "info";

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
  /** Every address the link was sent to, in order, when the scan followed it. */
  redirects?: string[];
  sourcesFailed: string[];
}

const FEED_TIMEOUT_MS = 4000;
const FEED_TTL_MS = 60 * 60 * 1000;
// The body read gets a budget of its own, well under the platform's limit, so a
// page that stalls costs a couple of seconds rather than the whole request. What
// the address, the certificate and the blocklists said is already in hand by
// then, so the answer is built from that. Two seconds, not three: a faster honest
// unknown beats a slower one.
const PAGE_BODY_BUDGET_MS = 2000;
const PAGE_TIMEOUT_MS = 8000;
const MAX_PAGE_BYTES = 200_000;
const MAX_REDIRECTS = 5;
// Total outbound time for one page walk, redirects included.
const TOTAL_FETCH_BUDGET_MS = 20000;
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
export function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const labels = host.split(".");
  if (labels.length <= 2) return host;
  const lastTwo = labels.slice(-2).join(".");
  if (MULTI_LABEL_SUFFIXES.has(lastTwo)) return labels.slice(-3).join(".");
  return lastTwo;
}

/**
 * Card fields, matched only against <input> and <form> markup. Running the
 * pattern over the whole document made every site with the standard
 * <meta name="twitter:card"> tag look like a payment page.
 */
export function detectCardField(html: string): boolean {
  const markup = html.toLowerCase().match(/<(?:input|form)\b[^>]*>/g) ?? [];
  return markup.some((tag) => CARD_FIELD_PATTERN.test(tag));
}

/** Password fields, matched only against <input> markup. */
export function detectPasswordField(html: string): boolean {
  const inputs = html.toLowerCase().match(/<input\b[^>]*>/g) ?? [];
  return inputs.some((tag) => /type\s*=\s*["']?password/.test(tag));
}

// Hosted form services. A small site that sends its contact form to Formspree,
// Google Forms or a newsletter provider is not exfiltrating anything, and
// flagging it told a Marrakech hotel that its own site was suspicious.
const FORM_ENDPOINT_ALLOWLIST = new Set([
  "formspree.io", "docs.google.com", "forms.gle", "typeform.com", "jotform.com",
  "mailchimp.com", "list-manage.com", "hubspot.com", "hsforms.com", "hsforms.net",
  "web3forms.com", "getform.io", "usebasin.com", "formsubmit.co", "tally.so",
  "airtable.com", "zapier.com", "wufoo.com", "123formbuilder.com", "cognitoforms.com",
  "paperform.co", "formcarry.com", "formbold.com", "staticforms.xyz", "fabform.io",
]);

/**
 * True when any form on the page posts to a different registrable domain than
 * the page itself. Every form is inspected, apex versus www is the same site,
 * and a post to a known form service is not counted.
 */
export function detectCrossOriginForm(html: string, pageUrl: string): boolean {
  let pageDomain: string;
  try {
    pageDomain = registrableDomain(new URL(pageUrl).hostname);
  } catch {
    return false;
  }
  const forms = html.toLowerCase().match(/<form\b[^>]*>/g) ?? [];
  for (const form of forms) {
    const action = form.match(/action\s*=\s*["']([^"']+)["']/);
    if (!action) continue;
    try {
      const targetHost = new URL(action[1], pageUrl).hostname.toLowerCase().replace(/\.$/, "");
      const target = registrableDomain(targetHost);
      const knownEndpoint = FORM_ENDPOINT_ALLOWLIST.has(target) || FORM_ENDPOINT_ALLOWLIST.has(targetHost);
      if (target !== pageDomain && !knownEndpoint) return true;
    } catch {
      // A malformed action is not evidence of anything.
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Content signals: what the page says, not what it is built from.
//
// The structural checks (a password field, a cross-origin form) miss a scam
// page that simply talks: a "free codes" page on an old domain with no form
// and no blocklist entry looks clean to them. These read the title and the
// visible text instead.
//
// Each one is deliberately narrow. A single content signal cannot reach
// dangerous: content is the easiest thing to get wrong, so it needs several
// independent signals agreeing (see decideVerdict).
// ---------------------------------------------------------------------------

/** Page text with scripts, styles and tags removed, lowercased and collapsed. */
export function pageText(html: string, limit = 8000): string {
  const withoutCode = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const withoutTags = withoutCode.replace(/<[^>]+>/g, " ");
  const decoded = withoutTags
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
  return decoded.toLowerCase().replace(/\s+/g, " ").trim().slice(0, limit);
}

/** The page's <title>, lowercased and collapsed. */
export function pageTitle(html: string): string {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return "";
  return match[1].replace(/\s+/g, " ").trim().toLowerCase().slice(0, 300);
}

// Scam phrasing that a legitimate shop, hotel or clinic has no reason to use.
// Word boundaries and a short window keep "life hacks" and "hackathon" out.
const SCAM_PHRASES: { label: string; pattern: RegExp }[] = [
  { label: "free codes", pattern: /\bfree\b[^.!?]{0,25}\b(codes?|robux|v-?bucks|gift ?cards?|followers|likes|subscribers|coins|gems)\b/ },
  { label: "generator or hack tool", pattern: /\b(generator|hack|cheat|crack|keygen|mod)\b[^.!?]{0,25}\b(tool|free|download|online|unlimited|account|password)\b/ },
  { label: "unlimited credits", pattern: /\bunlimited\b[^.!?]{0,20}\b(coins|gems|diamonds|robux|followers|credits|points)\b/ },
  { label: "cracked premium", pattern: /\b(full|premium)\b[^.!?]{0,15}\b(version|crack|keygen)\b[^.!?]{0,15}\b(free|download)\b/ },
  { label: "free streaming", pattern: /\bwatch\b[^.!?]{0,20}\b(free|without registration)\b[^.!?]{0,20}\b(movies?|series|live)\b/ },
];

/**
 * The behaviour that turns an address into a scam page: someone asked to
 * connect a wallet, to send or deposit to the address, promised a return, or
 * hurried along by a countdown. The address is the prop; this is the script.
 */

// ---------------------------------------------------------------------------
// Where the form sends, and the asks no legitimate service ever makes.
// ---------------------------------------------------------------------------

/** Third parties that legitimately receive form posts. */
const FORM_RECEIVER_ALLOWLIST = [
  "stripe.com", "paypal.com", "google.com", "gstatic.com", "recaptcha.net", "hcaptcha.com",
  "mailchimp.com", "list-manage.com", "hubspot.com", "hsforms.net", "salesforce.com", "typeform.com",
  "formspree.io", "netlify.com", "shopify.com", "klaviyo.com", "sendgrid.net", "auth0.com",
  "okta.com", "microsoftonline.com", "amazonaws.com", "cloudflare.com", "zendesk.com", "intercom.io",
];

export interface FormFact {
  action: string;
  host: string;
  hasPassword: boolean;
}

/** Every form on the page, with the host its action resolves to. */
export function formsInPage(html: string, pageUrl: string): FormFact[] {
  const forms: FormFact[] = [];
  let page: URL;
  try { page = new URL(pageUrl); } catch { return forms; }
  for (const match of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    const attrs = match[1] || "";
    const body = match[2] || "";
    const actionMatch = attrs.match(/action\s*=\s*["']([^"']*)["']/i);
    const action = actionMatch?.[1] ?? "";
    let host = page.hostname.toLowerCase();
    if (action) {
      try { host = new URL(action, page).hostname.toLowerCase(); } catch { host = page.hostname.toLowerCase(); }
    }
    const hasPassword = /type\s*=\s*["']password["']/i.test(body);
    forms.push({ action, host, hasPassword });
  }
  return forms;
}

/**
 * A form that sends what you type somewhere else, on a page that claims to be
 * someone. The allowlist is small and explicit: an unknown third party is the
 * finding, not an assumption of innocence.
 */
export function offsiteFormFinding(
  forms: FormFact[],
  pageHost: string,
  brand: string | null,
): { host: string; hasPassword: boolean; proof: boolean } | null {
  const pageDomain = registrableDomain(pageHost);
  for (const form of forms) {
    const host = form.host;
    const domain = registrableDomain(host);
    if (domain === pageDomain) continue;
    if (FORM_RECEIVER_ALLOWLIST.some((allowed) => domain === allowed || domain.endsWith("." + allowed))) continue;
    if (brand && (BRAND_HOSTS[brand] ?? []).includes(domain)) continue;
    return { host: domain, hasPassword: form.hasPassword, proof: Boolean(brand) };
  }
  return null;
}

// The ask, not the word: a warning never to share it must stay clean.
// The remote-access products used to take over a machine, and the words that
// make a phone number on a page into a support scam rather than a shop's
// helpline.
const REMOTE_ACCESS_TOOLS = ["anydesk", "teamviewer", "logmein", "supremo", "rustdesk", "screenconnect", "gotoassist"];
const SUPPORT_PHRASES = /call (our |the )?(support|help ?desk|technician)|technical support|your (computer|device|pc) (is|may be) (infected|at risk)|microsoft support|apple support|virus detected/i;

/**
 * The tech-support shape: a phone number and a remote-access product named on
 * the same page, or a number next to support wording. Either half alone is
 * ordinary — shops publish numbers, and AnyDesk's own site names AnyDesk.
 */
export function detectRemoteAccessSupport(text: string): string | null {
  const lowered = text.toLowerCase();
  const tool = REMOTE_ACCESS_TOOLS.find((name) => lowered.includes(name));
  const phone = /(\+?\d[\d\s().-]{8,}\d)/.test(text);
  if (tool && phone) return tool;
  const support = SUPPORT_PHRASES.test(text);
  if (support && phone) return "support wording";
  return null;
}

export function detectScamPhrases(text: string): string[] {
  const hits: string[] = [];
  for (const { label, pattern } of SCAM_PHRASES) {
    if (pattern.test(text)) hits.push(label);
  }
  return hits;
}

/**
 * A brand named in the page title on a domain that is not the brand's. The
 * domain itself is checked separately by typosquatBrand; this catches
 * "PayPal - Confirm your account" served from a domain with no brand in it.
 */
export function brandInTitle(title: string, host: string): string | null {
  if (!title) return null;
  if (isReferenceHost(host)) return null;
  const registrable = registrableDomain(host.toLowerCase());
  const official = new Set(Object.values(BRAND_HOSTS).flat());
  if (official.has(registrable)) return null;

  const tokens = title.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const brand of BRANDS) {
    if (!tokens.includes(brand)) continue;
    if (registrable.includes(brand)) continue;
    return brand;
  }
  return null;
}

/**
 * Urgency plus a demand: a deadline, an action the reader must take, and the
 * thing being threatened. All three have to be present, which is what keeps a
 * shop's "order within 2 days for delivery" out of it.
 */
export function detectUrgencyDemand(text: string): boolean {
  const deadline = /\b(within|in the next|under)\s+\d+\s*(hours?|hrs?|days?|minutes?)\b/.test(text);
  const action = /\b(suspend|suspended|blocked|closed|terminated|deactivated|verify|confirm|validate|update)\b/.test(text);
  const subject = /\b(account|card|payment|identity|login|access|subscription)\b/.test(text);
  return deadline && action && subject;
}

// A frame the visitor cannot see is worth asking about, but the most common
// one on the web is Google Tag Manager's noscript iframe, which is hidden by
// design on thousands of ordinary sites. Tag and analytics hosts are ignored.
const HIDDEN_STYLE = /(display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?\b|left\s*:\s*-\d{3,}|top\s*:\s*-\d{3,}|width\s*:\s*0(?:px)?\b|height\s*:\s*0(?:px)?\b)/;
const TRACKER_FRAME_HOSTS = ["googletagmanager.com", "google-analytics.com", "googlesyndication.com",
  "doubleclick.net", "facebook.net", "hotjar.com", "clarity.ms", "segment.io", "hs-scripts.com",
  "matomo", "piwik", "yandex.ru/metrika"];

function isHiddenTag(tag: string): boolean {
  return HIDDEN_STYLE.test(tag) || /\shidden(\s|=|>)/.test(tag) || /width\s*=\s*["']?0\b/.test(tag);
}

export function detectHiddenEmbed(html: string): boolean {
  const lower = html.toLowerCase();

  for (const tag of lower.match(/<iframe\b[^>]*>/g) ?? []) {
    if (!isHiddenTag(tag)) continue;
    const src = (tag.match(/src\s*=\s*["']([^"']+)["']/) ?? [])[1] ?? "";
    if (TRACKER_FRAME_HOSTS.some((tracker) => src.includes(tracker))) continue;
    return true;
  }

  // A hidden form matters only when it carries a password field: a hidden
  // newsletter or search form is ordinary markup on half the web.
  for (const match of lower.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)) {
    const openingTag = match[0].slice(0, match[0].indexOf(">") + 1);
    if (!isHiddenTag(openingTag)) continue;
    if (/<input\b[^>]*type\s*=\s*["']?password/.test(match[1])) return true;
  }
  return false;
}

// Payment endpoints that belong to a person, not a shop: a page asking for
// money through one of these is not running a normal checkout.
const PERSONAL_PAYMENT_HOSTS = ["paypal.me", "cash.app", "revolut.me", "wise.com/pay", "buymeacoffee.com", "ko-fi.com"];

export function detectOffsitePayment(html: string): boolean {
  const lower = html.toLowerCase();
  return PERSONAL_PAYMENT_HOSTS.some((host) => lower.includes(host));
}

// Free hosting: a shop can live here legitimately, so this is only ever
// context, never a finding on its own.
const FREE_HOSTS = ["weebly.com", "wixsite.com", "blogspot.com", "wordpress.com", "github.io",
  "netlify.app", "vercel.app", "web.app", "firebaseapp.com", "000webhostapp.com", "glitch.me",
  "sites.google.com", "tumblr.com", "jimdofree.com", "webnode.page",
  "pages.dev", "workers.dev", "r2.dev", "webflow.io", "bubbleapps.io", "carrd.co", "notion.site"];

/** Link shorteners, which hide where a redirect is going until it happens. */
const SHORTENER_HOSTS = new Set(["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly",
  "cutt.ly", "rb.gy", "shorturl.at", "rebrand.ly", "s.id", "t.ly", "lnkd.in", "tiny.cc", "v.gd"]);

/** Nameservers run by free hosts and throwaway DNS providers. */
// Free hosts and throwaway DNS only. Cloudflare, HiChina and DNSPod are excluded
// on purpose: they are infrastructure that large, legitimate sites use, and
// naming them here made coinbase.com and irs.gov look disposable.
const DISPOSABLE_NS = ["byet.org", "infinityfree", "000webhost", "parkingcrew", "sedoparking",
  "dnsowl.com", "registrar-servers.com"];

export interface CertificateFacts {
  validFromDays: number | null;
  issuer: string | null;
}

/**
 * The certificate the host presents, read from the handshake we are already
 * making. A certificate issued three days ago on a host named after a bank is the
 * same evidence as a domain registered three days ago, and it costs one connect.
 */
export function certificateFacts(host: string, timeoutMs = 5000): Promise<CertificateFacts> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (facts: CertificateFacts) => { if (!settled) { settled = true; resolve(facts); } };
    try {
      const socket = tlsConnect({ host, servername: host, port: 443, timeout: timeoutMs, rejectUnauthorized: false }, () => {
        const cert = socket.getPeerCertificate();
        const from = cert?.valid_from ? new Date(cert.valid_from) : null;
        const issuer = cert?.issuer?.O || cert?.issuer?.CN || null;
        const validFromDays = from && !Number.isNaN(from.getTime())
          ? Math.max(0, Math.floor((Date.now() - from.getTime()) / 86400000))
          : null;
        done({ validFromDays, issuer: typeof issuer === "string" ? issuer : null });
        socket.end();
      });
      socket.on("timeout", () => { done({ validFromDays: null, issuer: null }); socket.destroy(); });
      socket.on("error", () => done({ validFromDays: null, issuer: null }));
    } catch {
      done({ validFromDays: null, issuer: null });
    }
  });
}

/** The nameservers the domain delegates to, over DNS-over-HTTPS. */
export async function nameserversOf(domain: string, timeoutMs = 4000): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=NS`, {
      headers: { Accept: "application/dns-json" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return [];
    const payload: any = await response.json();
    const answers: any[] = Array.isArray(payload?.Answer) ? payload.Answer : [];
    return answers.filter((a) => a?.type === 2 && typeof a?.data === "string").map((a) => String(a.data).toLowerCase());
  } catch {
    return [];
  }
}

export function isFreeHost(host: string): boolean {
  const hostname = host.toLowerCase().replace(/\.$/, "");
  return FREE_HOSTS.some((suffix) => hostname === suffix || hostname.endsWith("." + suffix));
}

/** Codes whose presence means the verdict came from page content. */
export const CONTENT_SIGNAL_CODES = new Set([
  "CONTENT_SCAM_PHRASES",
  "CONTENT_BRAND_TITLE",
  "CONTENT_URGENCY_DEMAND",
  "CONTENT_HIDDEN_EMBED",
  "CONTENT_OFFSITE_PAYMENT",
  "CONTENT_FREE_HOST",
  "CONTENT_FREE_HOST_CREDENTIALS",
  "CONTENT_WALLET_DEPOSIT",
  "CERT_AGE_NEW",
  "CONTENT_TECH_SUPPORT",
]);

interface Feed {
  name: string;
  url: string;
  kind: "urls" | "domains";
}

// Keyless, verified from the sandbox: OpenPhish's public feed, Phishing Army's
// aggregate and Spam404's domain list all answer without a key. abuse.ch moved
// its exports behind a free Auth-Key on 21 October 2026, so URLhaus is optional
// and only used when URLHAUS_AUTH_KEY is set.
// No live feed queries. OpenPhish forbids commercial use and spam404 carries no
// licence at all, so both were removed from the scan path; abuse.ch requires a
// paid subscription for commercial use. Threat data now comes from Sussbury's
// own table (see ingest.ts and the threat_entries table), which the ingest job
// fills from sources whose terms permit it. An empty list here means a scan
// never calls a third party for blocklists.
const FEEDS: Feed[] = [];

interface CacheEntry {
  urls: Set<string>;
  domains: Set<string>;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

export function normalizeUrl(input: string): string | null {
  try {
    const parsed = new URL(input.trim());
    parsed.hash = "";
    const path = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${path}${parsed.search}`.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * The keys a threat-table lookup is allowed to match on.
 *
 * A feed that lists whole domains is stored under the bare host. A feed that
 * lists individual URLs is stored under the normalised URL, and matching only
 * its host would turn one reported page into a verdict on everything that host
 * serves: a single reported link on google.com would make google.com dangerous.
 * So the exact URL is tried first, and the host is only tried as an entry of
 * its own, which is how the domain feeds are stored.
 */
export function threatLookupKeys(url: string, host: string): string[] {
  const entry = normalizeUrl(url);
  if (!entry || entry === host) return [host];
  return [entry, host];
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
const COMMERCIAL_BRANDS = ["paypal", "amazon", "apple", "microsoft", "netflix", "google", "facebook",
  "whatsapp", "instagram", "chase", "bankofamerica", "wellsfargo", "dhl", "fedex", "ups",
  "coinbase", "binance", "outlook", "icloud", "dropbox", "linkedin", "stripe", "revolut"];

// Government bodies impersonated in the IC3 report's Government Impersonation
// category, with the domains that are actually theirs. The same imitation test
// applies: a host that carries the name but is not on the official list is
// copying it. The markets the product serves are represented, not only the US.
const BRANDS = [...COMMERCIAL_BRANDS, ...Object.keys(GOVERNMENT_BRANDS)];

export const BRAND_HOSTS: Record<string, string[]> = {
  paypal: ["paypal.com", "paypal.co.uk", "paypal.de", "paypal.fr", "paypal.es", "paypal.it", "paypal.nl",
    "paypal.ca", "paypal.com.au", "paypal.com.br", "paypal.com.mx", "paypal.me", "paypalobjects.com"],
  netflix: ["netflix.com", "netflix.co.uk", "netflix.de", "netflix.fr", "netflix.es", "netflix.nl", "netflix.ca"],
  instagram: ["instagram.com", "cdninstagram.com"],
  wellsfargo: ["wellsfargo.com"],
  coinbase: ["coinbase.com", "coinbase.co.uk", "coinbase.de", "pro.coinbase.com"],
  // Country domains of the same brands. Without these, google.co.kr reads as an
  // imitation of google.com, which is the worst kind of false positive we can
  // produce: the person is told a real site is a scam.
  google: ["google.com", "google.co.uk", "google.de", "google.fr", "google.es", "google.nl", "google.co.kr",
    "google.co.jp", "google.ca", "google.com.au", "google.it", "google.be", "google.ch", "google.at",
    "google.pt", "google.com.br", "google.com.mx", "google.co.ma", "google.ae", "google.co.in", "google.ru",
    "google.com.tr", "google.se", "google.dk", "google.no", "google.fi", "google.pl", "google.ie"],
  amazon: ["amazon.com", "amazon.co.uk", "amazon.de", "amazon.fr", "amazon.es", "amazon.it", "amazon.nl",
    "amazon.ca", "amazon.com.au", "amazon.co.jp", "amazon.in", "amazon.com.br", "amazon.com.mx", "amazon.ae",
    "amazon.com.tr", "amazon.se", "amazon.pl", "amazon.sg", "amazon.eg", "amazon.sa"],
  apple: ["apple.com", "apple.co.uk", "apple.de", "apple.fr", "apple.es", "apple.nl", "apple.ca", "apple.com.au",
    "icloud.com", "appleid.apple.com", "me.com"],
  microsoft: ["microsoft.com", "microsoftonline.com", "login.microsoftonline.com", "live.com", "office.com",
    "office365.com", "outlook.com", "microsoft.co.uk", "microsoft.de", "microsoft.fr", "microsoft.es",
    "microsoft.nl", "windows.com", "azure.com", "bing.com", "msn.com", "xbox.com", "sharepoint.com"],
  facebook: ["facebook.com", "fb.com", "fbcdn.net", "facebook.co.uk", "facebook.de", "facebook.fr"],
  whatsapp: ["whatsapp.com", "wa.me", "whatsapp.net"],
  chase: ["chase.com", "jpmorgan.com", "jpmorganchase.com"],
  bankofamerica: ["bankofamerica.com", "bofa.com"],
  dhl: ["dhl.com", "dhl.de", "dhl.co.uk", "dhl.fr", "dhl.nl"],
  fedex: ["fedex.com", "fedex.co.uk"],
  ups: ["ups.com", "ups.co.uk"],
  binance: ["binance.com", "binance.us", "binance.co.uk"],
  outlook: ["outlook.com", "outlook.office.com", "outlook.office365.com"],
  icloud: ["icloud.com", "icloud.com.cn"],
  linkedin: ["linkedin.com", "licdn.com"],
  stripe: ["stripe.com", "stripe.network"],
  revolut: ["revolut.com", "revolut.me"],
  ...GOVERNMENT_BRANDS,
};

/**
 * True when the host belongs to a brand we list, including its country domains
 * and the sign-in hosts its provider really uses. This is the guard that keeps a
 * wrong feed entry from condemning a real site.
 */
export function isBrandOwnedHost(host: string): string | null {
  const hostname = host.toLowerCase().replace(/\.$/, "");
  const registrable = registrableDomain(hostname);
  // Only a domain that has been proven to belong to the brand counts. The registry
  // is where we look for candidates; this is where ownership is decided.
  for (const [brand, owned] of Object.entries(BRAND_HOSTS)) {
    for (const domain of owned) {
      const candidate = hostname === domain || hostname.endsWith("." + domain) || registrable === domain;
      // The proof may be on the exact host (login.microsoftonline.com is proven by
      // its certificate) even when the registrable domain above it is not.
      if (candidate && (isVerifiedBrandDomain(registrable) || isVerifiedBrandDomain(hostname))) return brand;
    }
  }
  return null;
}



/**
 * Hosts that are allowed to name any brand without imitating it: a government's
 * own domain, a news site, an encyclopedia. A page on a newspaper site that
 * writes about the IRS is not impersonating the IRS.
 *
 * This is the single place that decision is made, so the host check and the
 * title check cannot drift apart.
 */
const REFERENCE_HOST_SUFFIXES = [
  ".gov", ".gov.uk", ".gouv.fr", ".gob.es", ".gov.ma", ".europa.eu",
  "wikipedia.org", "wikimedia.org", "britannica.com", "snopes.com",
];

const NEWS_HOSTS = [
  "bbc.co.uk", "bbc.com", "cnn.com", "nytimes.com", "washingtonpost.com", "theguardian.com",
  "reuters.com", "apnews.com", "bloomberg.com", "ft.com", "wsj.com", "lemonde.fr", "lefigaro.fr",
  "elpais.com", "elmundo.es", "spiegel.de", "zeit.de", "nrc.nl", "volkskrant.nl", "hespress.com",
  "moroccoworldnews.com", "h24info.ma", "le360.ma", "techcrunch.com", "theverge.com", "wired.com",
  "arstechnica.com", "krebsonsecurity.com", "bleepingcomputer.com", "theregister.com",
];

export function isReferenceHost(host: string): boolean {
  const registrable = registrableDomain(host.toLowerCase());
  if (REFERENCE_HOST_SUFFIXES.some((suffix) => host.toLowerCase().endsWith(suffix) || registrable === suffix.replace(/^\./, ''))) return true;
  return NEWS_HOSTS.includes(registrable);
}

/**
 * Brand impersonation, judged on whole labels and tokens rather than on any
 * substring of the host. The old check fired on "groups.ma" (it contains "ups")
 * and could never recognise a brand's own co.ma domain, because it compared the
 * last two labels instead of the registrable domain.
 */
export function typosquatBrand(host: string): string | null {
  if (isReferenceHost(host)) return null;
  const hostname = host.toLowerCase().replace(/\.$/, "");
  const registrable = registrableDomain(hostname);
  const registrableLabels = registrable.split(".");
  const subdomainLabels = hostname.split(".").slice(0, -registrableLabels.length);
  const candidates = [...subdomainLabels, registrableLabels[0]].filter(Boolean);

  for (const brand of BRANDS) {
    const official = BRAND_HOSTS[brand] ?? [];
    if (official.includes(registrable)) continue;

    for (const label of candidates) {
      // A whole token: paypal, paypal-login, secure-paypal, paypal1.example.ma
      const tokens = label.split(/[^a-z0-9]+/).filter(Boolean);
      // The brand's own name, alone, on a domain we cannot prove: that is unproven,
      // not an imitation. amazon.co.uk is not a scam because we have not verified
      // Amazon's UK domain yet.
      if (tokens.length === 1 && tokens[0] === brand && !isVerifiedBrandDomain(registrable)) continue;
      if (tokens.includes(brand)) return brand;
      if (label.startsWith(brand + "-") || label.startsWith(brand + "_") || label.endsWith("-" + brand) || label.endsWith("_" + brand)) {
        return brand;
      }
      // One-character substitution or omission. Only worth asking of brands
      // long enough that a neighbour word is unlikely to collide.
      if (brand.length >= 5 && Math.abs(label.length - brand.length) <= 1 && editDistanceAtMostOne(label, brand)) {
        return brand;
      }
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

export interface PageFacts {
  reached: boolean;
  finalUrl?: string;
  /** The HTTP status the page answered with, when it answered at all. */
  status?: number;
  /** What the host said it was sending, so a file is never judged as a page. */
  contentType?: string;
  /** A body that is a file rather than a page: its bytes are not read. */
  fileKind?: FileKind;
  /** A sign-in or anti-bot screen standing where the page should be. */
  wall?: boolean;
  redirects: string[];
  crossDomainRedirect: boolean;
  tlsValid: boolean | null;
  passwordField: boolean;
  cardField: boolean;
  crossOriginForm: boolean;
  title: string;
  text: string;
  hiddenEmbed: boolean;
  offsitePayment: boolean;
  /** The body as fetched, for the form parser. */
  html?: string;
}

/**
 * Addresses the scanner must never be pointed at.
 *
 * The check used to compare the URL to four strings ("localhost", "127.0.0.1",
 * "::1", "[::1]"), which a decimal IP, 127.0.0.2, an IPv6-mapped address or a
 * public name that redirects to 169.254.169.254 walks straight past. The guard
 * now resolves the hostname and looks at the addresses themselves, before the
 * first request and again on every redirect hop.
 */
export function isPrivateAddress(address: string): boolean {
  const ip = (address || "").trim().toLowerCase();
  if (!ip) return true;
  if (ip.includes(":")) return isPrivateV6(ip);
  return isPrivateV4(ip);
}

function isPrivateV4(ip: string): boolean {
  const parts = ip.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;            // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;   // carrier-grade NAT
  if (a === 192 && b === 0) return true;               // 192.0.0.0/24, 192.0.2.0/24
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;                           // multicast and reserved
  return false;
}

/** Eight hextets, or null when the text is not an IPv6 address. */
function parseIpv6(input: string): number[] | null {
  let v6 = input.replace(/^\[|\]$/g, "");
  const zone = v6.indexOf("%");
  if (zone !== -1) v6 = v6.slice(0, zone);
  if (!v6.includes(":")) return null;

  // A dotted IPv4 tail (::ffff:127.0.0.1) is two hextets in disguise.
  const lastColon = v6.lastIndexOf(":");
  const tail = v6.slice(lastColon + 1);
  if (tail.includes(".")) {
    const parts = tail.split(".").map((part) => Number(part));
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    v6 = `${v6.slice(0, lastColon + 1)}${((parts[0] << 8) | parts[1]).toString(16)}:${((parts[2] << 8) | parts[3]).toString(16)}`;
  }

  const halves = v6.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 ? (halves[1] ? halves[1].split(":") : []) : null;

  let groups: string[];
  if (rest === null) {
    if (head.length !== 8) return null;
    groups = head;
  } else {
    const zeros = 8 - head.length - rest.length;
    if (zeros < 0) return null;
    groups = [...head, ...Array(zeros).fill("0"), ...rest];
  }
  if (groups.length !== 8) return null;
  const nums = groups.map((group) => (/^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN));
  return nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff) ? null : nums;
}

function isPrivateV6(ip: string): boolean {
  const h = parseIpv6(ip);
  if (!h) return true;

  // ::/96 (unspecified, loopback, and the deprecated compatible form)
  if (h.slice(0, 6).every((n) => n === 0)) return true;
  // ::ffff:0:0/96, an IPv4 address wearing an IPv6 coat. Both the dotted and the
  // hex spelling arrive here as the same eight hextets.
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff) {
    return isPrivateV4(`${h[6] >> 8}.${h[6] & 0xff}.${h[7] >> 8}.${h[7] & 0xff}`);
  }
  // 64:ff9b::/96 NAT64: an IPv4 address in the last two hextets. Without this,
  // 64:ff9b::7f00:1 is a public-looking IPv6 address that reaches 127.0.0.1.
  if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return isPrivateV4(`${h[6] >> 8}.${h[6] & 0xff}.${h[7] >> 8}.${h[7] & 0xff}`);
  }
  // 100::/64 discard-only
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
  // 2001::/32 Teredo, 2001:db8::/32 documentation
  if (h[0] === 0x2001 && (h[1] === 0x0000 || h[1] === 0x0db8)) return true;
  // 2002::/16 6to4 carries an IPv4 address in hextets 1 and 2
  if (h[0] === 0x2002) return isPrivateV4(`${h[1] >> 8}.${h[1] & 0xff}.${h[2] >> 8}.${h[2] & 0xff}`);
  // fc00::/7 unique local
  if ((h[0] & 0xfe00) === 0xfc00) return true;
  // fe80::/10 link-local
  if ((h[0] & 0xffc0) === 0xfe80) return true;
  // ff00::/8 multicast
  if ((h[0] & 0xff00) === 0xff00) return true;
  return false;
}

/** Test seam: the same guard, with the resolver supplied. */
export function resolveOnceForTest(
  host: string,
  resolver: (host: string) => Promise<{ address: string; family?: number }[]>,
): Promise<PinnedAddress | null> {
  return assertPublicHost(host, resolver);
}

export interface PinnedAddress {
  address: string;
  family: number;
}

/**
 * Throws when the host resolves to an address the scanner may not touch, and
 * otherwise returns the address it checked.
 *
 * The address comes back so the connection can be made to it rather than to the
 * name. Resolving here and connecting to the name lets an attacker answer with a
 * public address for the check and a private one a moment later for the fetch:
 * that is DNS rebinding, and the only defence is to resolve once and then use
 * what was resolved.
 */
export async function assertPublicHost(
  hostname: string,
  resolver: (host: string) => Promise<{ address: string; family?: number }[]> = (host) =>
    lookup(host, { all: true, verbatim: true }) as any,
): Promise<PinnedAddress | null> {
  const host = (hostname || "").replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) throw new Error("BLOCKED_HOST");
  if (host === "localhost" || host.endsWith(".localhost")) throw new Error("BLOCKED_HOST");
  if (/^[0-9.]+$/.test(host) || host.includes(":")) {
    if (isPrivateAddress(host)) throw new Error("BLOCKED_HOST");
    return { address: host, family: host.includes(":") ? 6 : 4 };
  }
  let addresses: { address: string; family?: number }[];
  try {
    addresses = await resolver(host);
  } catch (error: any) {
    // A name that does not resolve is not a private address and the person
    // deserves the difference: a scam domain that has been taken down is
    // evidence the scam existed, not a refusal.
    const code = error?.code === "ENOTFOUND" || error?.code === "ENODATA" || error?.code === "EAI_AGAIN"
      ? "HOST_NOT_RESOLVING"
      : "BLOCKED_HOST";
    throw new Error(code);
  }
  if (addresses.length === 0) throw new Error("HOST_NOT_RESOLVING");
  if (addresses.some((entry) => isPrivateAddress(entry.address))) throw new Error("BLOCKED_HOST");
  const chosen = addresses[0];
  return { address: chosen.address, family: chosen.family ?? (chosen.address.includes(":") ? 6 : 4) };
}

export type FileKind = "pdf" | "image" | "document" | "archive" | "audio" | "video" | "other";

/**
 * What kind of file a host sent, read from the content type and the path.
 *
 * The point is not to classify it perfectly but to be able to say what it is:
 * a link that opens a PDF is not a page, and answering "safe" about a document
 * nobody opened is a claim the scan did not make.
 */
export function fileKindOf(contentType: string, url: string): FileKind {
  const type = (contentType || "").toLowerCase();
  const path = (() => { try { return new URL(url).pathname.toLowerCase(); } catch { return ""; } })();
  if (type.includes("pdf") || path.endsWith(".pdf")) return "pdf";
  if (type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg|heic|avif)$/.test(path)) return "image";
  if (type.includes("zip") || type.includes("compressed") || type.includes("tar") ||
    /\.(zip|rar|7z|gz|tgz|tar|dmg|exe|msi|apk|iso)$/.test(path)) return "archive";
  if (type.startsWith("audio/")) return "audio";
  if (type.startsWith("video/")) return "video";
  if (type.includes("word") || type.includes("excel") || type.includes("spreadsheet") ||
    type.includes("presentation") || type.includes("officedocument") || type.includes("opendocument") ||
    type.startsWith("text/csv") || type.startsWith("text/plain") || type.startsWith("application/json") ||
    /\.(docx?|xlsx?|pptx?|odt|ods|csv|txt|rtf)$/.test(path)) return "document";
  return "other";
}

// Screens that stand where a page should be: a sign-in demand, a bot check, a
// JavaScript shell. Reading one and calling the result clean is the mistake this
// list exists to stop.
const WALL_MARKERS = [
  // Only phrases that are a wall on their own. A plain "sign in" link is in the
  // header of nearly every real site, and keying on it made google.com,
  // github.com and cloudflare.com look unreadable.
  "just a moment",
  "attention required",
  "checking your browser",
  "verify you are human",
  "enable javascript",
  "javascript is not available",
  "activer javascript",
  "aktivieren sie javascript",
  "you need to enable javascript",
  "please turn javascript on",
  "log in to continue",
  "login to continue",
  "sign in to continue",
  "you must log in",
  "you must sign in",
  "this content isn't available",
  "this content is no longer available",
];

/**
 * True when the body is a wall rather than the page somebody linked to.
 *
 * A wall puts its demand at the top, so only the opening of the page is read for
 * one; an article that mentions signing in further down is an article. A large
 * payload with nothing readable in it is the other shape: a JavaScript shell
 * that renders somewhere the scanner cannot follow.
 */
export function detectWall(html: string, title: string, text: string): boolean {
  // A JavaScript shell: a page's worth of HTML with almost nothing readable in
  // it. This is what a blocked or client-rendered page looks like from outside.
  if (html.length >= 3000 && text.length < 300) return true;
  // The text that was extracted is a payload, not prose.
  if (/"require"\s*:/.test(text) || /^\s*\.[a-z0-9_-]+\{[^}]*\}/.test(text)) return true;
  // A body that opens by asking for a sign-in or for JavaScript. Only the
  // opening counts: every real page has a "log in" link somewhere in its
  // navigation, and a wall puts the demand first.
  const head = `${title} ${text}`.toLowerCase().replace(/\u2019/g, "'").slice(0, 100);
  const marker = WALL_MARKERS.find((candidate) => head.includes(candidate));
  if (marker && text.length < 7000) return true;
  return false;
}

export async function inspectPage(
  url: string,
  options: { allowPrivateHosts?: boolean; bodyTimeoutMs?: number } = {},
): Promise<PageFacts> {
  const facts: PageFacts = {
    reached: false, redirects: [], crossDomainRedirect: false, tlsValid: null,
    passwordField: false, cardField: false, crossOriginForm: false,
    title: "", text: "", hiddenEmbed: false, offsitePayment: false,
  };

  try {
    let current = url;
    // One clock for the whole walk. Five hops at eight seconds each is forty
    // seconds of outbound time inside a function that is allowed sixty, and the
    // page body gets its own budget on top. When the clock runs out the facts
    // say "not reached", which the verdict reports as unknown, never as safe.
    const deadline = Date.now() + TOTAL_FETCH_BUDGET_MS;
    for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
      if (Date.now() >= deadline) {
        console.warn("[signals] page inspection stopped: out of time");
        break;
      }
      // Re-checked on every hop: a public URL is allowed to redirect anywhere,
      // and the redirect is where an internal address gets reached.
      const hostname = new URL(current).hostname;
      // Only the two web ports. A scanner that will connect to any port is a
      // port scanner, and the addresses that answer on odd ports are the ones
      // this guard exists to keep away from.
      // Tests reach an ephemeral local port with allowPrivateHosts, so the port
      // rule rides with the private-host rule: production scans only ever open
      // 80 and 443.
      const port = new URL(current).port;
      if (!options.allowPrivateHosts && port && port !== "80" && port !== "443") {
        console.warn("[signals] page inspection stopped: port not allowed");
        break;
      }
      const pinned = options.allowPrivateHosts ? null : await assertPublicHost(hostname);
      const response = await fetchPage(
        current,
        pinned ?? { address: hostname, family: 4 },
        options.bodyTimeoutMs,
      );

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
      facts.status = response.status;
      facts.tlsValid = current.startsWith("https:") ? true : false;

      const contentType = response.headers.get("content-type") ?? "";
      facts.contentType = contentType;
      if (!contentType.toLowerCase().includes("text/html")) {
        // A PDF or an image is a file, not a page. Its bytes are never read, and
        // the answer has to say that instead of borrowing the silence of a page
        // that was read and had nothing wrong in it.
        facts.fileKind = fileKindOf(contentType, current);
        break;
      }
      if (contentType.includes("text/html")) {
        const body = (await response.text()).slice(0, MAX_PAGE_BYTES).toLowerCase();
        facts.passwordField = detectPasswordField(body);
        facts.cardField = detectCardField(body);
        facts.crossOriginForm = detectCrossOriginForm(body, current);
        facts.title = pageTitle(body);
        facts.text = pageText(body);
        facts.html = body;
        facts.hiddenEmbed = detectHiddenEmbed(body);
        facts.offsitePayment = detectOffsitePayment(body);
        facts.wall = detectWall(body, facts.title, facts.text);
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
interface PageResponse {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

/**
 * One GET, connected to an address that has already been checked.
 *
 * `fetch` cannot be told which address to use, so the request is made with
 * node:http(s) and a pinned lookup: whatever DNS says a second time cannot change
 * where this connects. The Host header and the TLS server name still carry the
 * real name, so the site answers normally.
 */
function requestPinned(url: string, pinned: PinnedAddress, bodyTimeoutMs: number): Promise<PageResponse> {
  return new Promise((resolve, reject) => {
    let target: URL;
    try { target = new URL(url); } catch { reject(new Error("URL_INVALID")); return; }
    const isHttps = target.protocol === "https:";
    const transport = isHttps ? httpsRequest : httpRequest;
    const request = transport({
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      path: `${target.pathname}${target.search}`,
      method: "GET",
      servername: isHttps ? target.hostname : undefined,
      headers: {
        Host: target.host,
        "User-Agent": PAGE_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "fr,en;q=0.8",
      },
      // The pin: this is the only address the connection may use.
      // Node asks with `all: true` when it is choosing between addresses, and
      // wants an array in that case and a single address otherwise.
      lookup: (_hostname: string, lookupOptions: any, callback: any) => {
        if (lookupOptions && lookupOptions.all) {
          callback(null, [{ address: pinned.address, family: pinned.family }]);
        } else {
          callback(null, pinned.address, pinned.family);
        }
      },
    } as any, (response: any) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= MAX_PAGE_BYTES) chunks.push(chunk);
      });
      response.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        resolve({
          status: response.statusCode ?? 0,
          headers: { get: (name: string) => {
            const value = response.headers[name.toLowerCase()];
            return Array.isArray(value) ? value[0] ?? null : value ?? null;
          } },
          text: async () => body,
        });
      });
      response.on("error", reject);
    });
    request.setTimeout(bodyTimeoutMs, () => {
      request.destroy(Object.assign(new Error("PAGE_TIMEOUT"), { name: "AbortError" }));
    });
    request.on("error", reject);
    request.end();
  });
}

async function fetchPage(url: string, pinned: PinnedAddress, bodyTimeoutMs: number = PAGE_TIMEOUT_MS): Promise<PageResponse> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await requestPinned(url, pinned, bodyTimeoutMs);
    } catch (error: any) {
      // A page that ran out of its budget will run out of it again. Retrying a
      // timeout doubles the wait for an answer we are not going to get, and the
      // person is watching the clock.
      if (error?.name === "AbortError" || error?.message === "PAGE_TIMEOUT") throw error;
      lastError = error;
    }
  }
  throw lastError ?? new Error("PAGE_FETCH_FAILED");
}

const SEVERITY_WEIGHT: Record<SignalSeverity, number> = { proof: 100, high: 40, medium: 15, low: 5, info: 0 };

/**
 * The one place a verdict is decided.
 *
 * - A single heuristic can never reach "dangerous": the heaviest one weighs 40,
 *   and dangerous needs external evidence (a blocklist hit or brand
 *   impersonation) or 70 points from several independent signals.
 * - "unknown" is a real state. It is used when the page was never opened, or
 *   when a blocklist could not be reached, because those are exactly the checks
 *   that would have caught a bad site. An unverified link is never called safe.
 */
export function decideVerdict(
  signals: Signal[],
  pageReached: boolean,
  sourcesFailed: string[] = [],
): { verdict: SignalReport["verdict"]; riskScore: number | null } {
  const score = Math.max(0, Math.min(100, signals.reduce((total, signal) => total + SEVERITY_WEIGHT[signal.severity], 0)));
  const externalEvidence = signals.some(
    (signal) =>
      (signal.code === "LISTED_BLOCKLIST" && !signal.params?.downgraded) ||
      signal.code === "BRAND_IMPERSONATION",
  );
  // Content is the easiest layer to get wrong, so it is held to a higher bar
  // than the rest: three separate content findings have to agree before page
  // wording alone can reach dangerous. One on its own is at most suspicious,
  // and usually less than that.
  const contentAgreement = new Set(
    signals.filter((signal) => CONTENT_SIGNAL_CODES.has(signal.code)).map((signal) => signal.code),
  ).size >= 3;

  // A proof finding is not weighed against anything: a page that asks for a seed
  // phrase is a scam even if every other signal is clean.
  const proof = signals.some((signal) => signal.severity === "proof");

  let verdict: SignalReport["verdict"];
  if (proof || externalEvidence || score >= 70 || (contentAgreement && pageReached && score >= 45)) verdict = "dangerous";
  else if (score >= 25) verdict = "suspicious";
  else if (!pageReached || sourcesFailed.length > 0) verdict = "unknown";
  else verdict = "safe";

  const riskScore = verdict === "unknown" ? null : verdict === "safe" ? Math.min(score, 15) : proof ? 100 : score;
  return { verdict, riskScore };
}

export interface AnalyzeOptions {
  /** Registration age in days, or null when neither RDAP nor WHOIS could answer. */
  domainAgeDays: number | null;
  /** What Sussbury's own threat table said about this host, if it was asked. */
  threatTable?: { status: "hit" | "clean" | "stale" | "unavailable"; source?: string };
  /** DNS-over-HTTPS answer for the host, when one was made. */
  dns?: "resolves" | "no-record" | "unknown";
  /**
   * The same two lookups for a host a redirect landed on. A short link is only
   * as good as its destination, so the destination is asked the same question.
   */
  destination?: (host: string) => Promise<{
    domainAgeDays: number | null;
    threatTable?: { status: "hit" | "clean" | "stale" | "unavailable"; source?: string };
  }>;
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
  // Sussbury's own table first: it is a single indexed lookup and it does not
  // depend on a third party being up. A stale table is not trusted, and a scan
  // that could not consult one is reported as unverified rather than safe.
  const normalized = normalizeUrl(url);
  const table = options.threatTable;

  if (table?.status === "hit") {
    sourcesChecked.push("threat-table");
    signals.push({ code: "LISTED_BLOCKLIST", severity: "high", params: { source: table.source ?? "threat-table" } });
  } else if (table?.status === "clean") {
    sourcesChecked.push("threat-table");
  } else if (table) {
    // stale or unavailable: fall back to a live fetch, of which there are
    // currently none, and record that the blocklist check did not run.
    const feeds = await Promise.all(FEEDS.map(async (feed) => ({ feed, data: await getFeed(feed) })));
    for (const { feed, data } of feeds) {
      if (!data) { sourcesFailed.push(feed.name); continue; }
      sourcesChecked.push(feed.name);
      const exactHit = normalized ? data.urls.has(normalized) : false;
      if (exactHit || hostMatches(host, data.domains)) {
        signals.push({ code: "LISTED_BLOCKLIST", severity: "high", params: { source: feed.name } });
      }
    }
    if (sourcesChecked.length === 0) sourcesFailed.push("threat-table");
  }

  // 1b. DNS ---------------------------------------------------------------
  // A name that does not resolve cannot be opened at all, which is worth
  // saying out loud instead of letting the page check fail silently.
  if (options.dns === "no-record") {
    signals.push({ code: "DNS_NO_RECORD", severity: "low" });
  }

  const urlhaus = await checkUrlhaus(url);
  if (urlhaus.checked) {
    sourcesChecked.push("urlhaus");
    if (urlhaus.listed) signals.push({ code: "LISTED_BLOCKLIST", severity: "high", params: { source: "urlhaus" } });
  } else if (process.env.URLHAUS_AUTH_KEY?.trim()) {
    sourcesFailed.push("urlhaus");
  }

  // 1b. A feed entry against a domain we know a brand owns is a feed error, not
  // evidence. Google's own Korean domain was in our feed and the engine called it
  // a scam at full score. A feed that is wrong about Google will be wrong about
  // other things.
  //
  // The hit is never deleted here. It is recorded, and the decision to soften it
  // waits until the page has been opened, because a hit on a shared host
  // (docs.google.com, forms.office.com) is where a phishing page lives under a
  // name we trust, and a hit we overrule is not a blocklist. See step 4d.
  const ownedBrand = isBrandOwnedHost(host);
  const feedHit = signals.some((signal) => signal.code === "LISTED_BLOCKLIST");
  if (ownedBrand && feedHit) {
    console.error(`[Sussbury Feed Error] blocklist listed ${host}, which belongs to ${ownedBrand}`);
    signals.push({ code: "FEED_ERROR_BRAND_OWNED", severity: "info", params: { brand: ownedBrand } });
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
  const brand = ownedBrand ? null : typosquatBrand(host);
  if (brand) signals.push({ code: "BRAND_IMPERSONATION", severity: "high", params: { brand } });
  // The Moroccan list, on the host itself: a page with no title still has a
  // domain name, and attijariwafabank.cn is copying a bank whatever it serves.
  const moroccanHostBrand = moroccanBrandInHost(host);
  if (moroccanHostBrand && moroccanHostBrand.name !== brand) {
    signals.push({
      code: "BRAND_IMPERSONATION",
      severity: moroccanHostBrand.confidence === "dns-only" ? "medium" : "high",
      params: { brand: moroccanHostBrand.name },
    });
  }

  // 3b. What the address and the protocol already prove ------------------
  // A page that is not encrypted and that names a brand it does not own has
  // already told us everything a verdict needs. Waiting for a body that may
  // never arrive only makes the most obvious scam the slowest answer.
  const schemeIsHttps = url.toLowerCase().startsWith("https:");
  const namesABrand = signals.some((signal) => signal.code === "BRAND_IMPERSONATION");
  if (!schemeIsHttps && namesABrand) {
    signals.push({ code: "NO_HTTPS", severity: "medium" });
    const { verdict, riskScore } = decideVerdict(signals, true, sourcesFailed);
    return { signals, verdict, riskScore, sourcesChecked, sourcesFailed };
  }

  // 4. Redirects, TLS, page content --------------------------------------
  const domain = registrableDomain(host);
  let [page, certificate, nameservers] = await Promise.all([
    inspectPage(url, { bodyTimeoutMs: PAGE_BODY_BUDGET_MS }),
    certificateFacts(host),
    nameserversOf(domain),
  ]);
  // An https attempt that fails is not the end. A site that serves only over http
  // is exactly the kind of site worth judging, and "no HTTPS at all" is a finding
  // rather than a reason to give up. The http scan keeps that finding.
  if (!page.reached && url.toLowerCase().startsWith("https:")) {
    const plain = `http://${url.slice("https://".length)}`;
    const fallback = await inspectPage(plain, { bodyTimeoutMs: PAGE_BODY_BUDGET_MS });
    if (fallback.reached) {
      page = fallback;
      signals.push({ code: "NO_HTTPS", severity: "medium", params: { served: "http only" } });
    }
  }
  // A downgrade inside the chain is its own finding, and a stronger one when it
  // lands on a different host.
  const chain = [url, ...page.redirects];
  for (let hop = 1; hop < chain.length; hop++) {
    const before = chain[hop - 1];
    const after = chain[hop];
    if (before.startsWith("https:") && after.startsWith("http:")) {
      let sameHost = false;
      try { sameHost = new URL(before).hostname === new URL(after).hostname; } catch {}
      signals.push({
        code: sameHost ? "HTTPS_DOWNGRADE" : "HTTPS_DOWNGRADE_OFFSITE",
        severity: sameHost ? "medium" : "high",
        params: { host: (() => { try { return new URL(after).hostname; } catch { return after; } })() },
      });
    }
  }
  if (page.redirects.length >= 3 && !ownedBrand) {
    signals.push({ code: "MANY_REDIRECTS", severity: "medium", params: { count: page.redirects.length } });
  }
  // A hop through a shortener, or a redirect that lands on a free host, is how a
  // link hides where it is going until the last moment.
  const hopHosts = page.redirects.map((hop) => {
    try { return new URL(hop).hostname.toLowerCase(); } catch { return ""; }
  }).filter(Boolean);
  const shortenerHop = hopHosts.find((hop) => SHORTENER_HOSTS.has(registrableDomain(hop)) || SHORTENER_HOSTS.has(hop));
  if (shortenerHop) {
    signals.push({ code: "REDIRECT_THROUGH_SHORTENER", severity: "medium", params: { host: shortenerHop } });
  }
  const freeHostHop = hopHosts.find((hop) => isFreeHost(hop));
  if (freeHostHop && freeHostHop !== host) {
    signals.push({ code: "REDIRECT_TO_FREE_HOST", severity: "medium", params: { host: registrableDomain(freeHostHop) } });
  }
  // A brand's own domain renews its certificate and redirects across its own
  // hosts as a matter of routine. Those two say nothing about a site we already
  // know the brand owns, so they are not counted against it.
  if (!ownedBrand && certificate.validFromDays !== null && certificate.validFromDays <= 30) {
    signals.push({
      code: "CERT_AGE_NEW",
      severity: "medium",
      params: { days: certificate.validFromDays, issuer: certificate.issuer ?? "unknown" },
    });
  }
  const disposableNs = nameservers.find((ns) => DISPOSABLE_NS.some((provider) => ns.includes(provider)));
  if (page.crossDomainRedirect && !ownedBrand) {
    signals.push({ code: "CROSS_DOMAIN_REDIRECT", severity: "medium", params: { count: page.redirects.length } });
  }
  if (page.tlsValid === false) {
    signals.push({ code: "NO_HTTPS", severity: "medium" });
  }
  // A page asking for a password or a card is what every shop and login page
  // does. On its own it is context, not a finding, so it weighs little; it only
  // matters next to evidence like a brand-new domain or a form posting away.
  if (page.passwordField) signals.push({ code: "PAGE_PASSWORD_FIELD", severity: "low" });
  if (page.cardField) signals.push({ code: "PAGE_CARD_FIELD", severity: "low" });
  if (page.crossOriginForm) signals.push({ code: "PAGE_CROSS_ORIGIN_FORM", severity: "high" });
  if (!page.reached) signals.push({ code: "PAGE_UNREACHABLE", severity: "info" });

  // 4a-bis. Where the link actually landed, what it actually was -----------
  const finalHost = (() => {
    try { return new URL(page.finalUrl ?? url).hostname.toLowerCase(); } catch { return host; }
  })();
  const finalApex = registrableDomain(finalHost);
  const leftTheHost = finalApex !== registrableDomain(host) && finalApex !== "";

  // A link that redirects somewhere and then cannot be opened is not a plain
  // unknown: the wrapper is hiding a destination that no longer answers, and
  // that is a finding about the link itself.
  if (!page.reached && page.redirects.length > 0) {
    signals.push({
      code: "WRAPPED_LINK_UNREACHABLE",
      severity: "high",
      params: { wrapper: host, destination: finalHost || "unknown" },
    });
  }

  // The destination is judged too, not just the wrapper it was reached through.
  // A short link is only ever as good as where it goes.
  if (leftTheHost && options.destination) {
    try {
      const landed = await options.destination(finalHost);
      sourcesChecked.push("destination");
      if (landed.threatTable?.status === "hit") {
        signals.push({
          code: "LISTED_BLOCKLIST",
          severity: "high",
          params: { source: landed.threatTable.source ?? "threat table", via: host },
        });
      }
      if (landed.domainAgeDays !== null && landed.domainAgeDays <= 7) {
        signals.push({ code: "DOMAIN_AGE_NEW", severity: "high", params: { days: landed.domainAgeDays, host: finalHost } });
      }
    } catch (error: any) {
      // The destination check failing is worth a log, but it must not turn a
      // page that was read into an unknown one.
      console.warn("[Sussbury Destination Check Failed]:", error?.message || error);
    }
  }

  // A file is not a page. Its contents are never read, so the answer says what
  // it is and whether we know the host, instead of borrowing a clean page's
  // silence.
  if (page.reached && page.fileKind) {
    signals.push({ code: "FILE_NOT_READ", severity: "info", params: { kind: page.fileKind } });
    const hostKnown = Boolean(ownedBrand) || (options.domainAgeDays !== null && options.domainAgeDays >= 365);
    if (!hostKnown) {
      signals.push({ code: "FILE_HOST_UNKNOWN", severity: "info", params: { host: finalApex || host } });
    }
  }

  // A sign-in or anti-bot screen is not the page. The verdict has to say the
  // body could not be read rather than judging the wall as if it were content.
  if (page.reached && page.wall) {
    signals.push({ code: "PAGE_LOGIN_WALL", severity: "info", params: { host: finalHost || host } });
  }

  // 4d-early. The feed hit against a brand's own domain ---------------------
  // Only the brand's own apex or www host is softened, and only when the page
  // itself opened. A shared user-content host keeps the hit at full weight: that
  // is exactly where a phishing form lives under a name we trust.
  const apex = registrableDomain(host);
  const atBrandApex = host === apex || host === `www.${apex}`;
  const pageOpened = page.reached && typeof page.status === "number" && page.status >= 200 && page.status < 300;
  if (ownedBrand && feedHit && atBrandApex && pageOpened) {
    const hit = signals.find((signal) => signal.code === "LISTED_BLOCKLIST");
    if (hit) {
      hit.severity = "low";
      hit.params = { ...(hit.params ?? {}), downgraded: "the brand owns this domain" };
    }
  }
  // The feed says this is bad and the page could not be opened where it was
  // stored: we cannot check it, so we say that instead of calling it clean.
  const feedHitUnchecked = Boolean(ownedBrand) && feedHit && !pageOpened;
  if (feedHitUnchecked) {
    signals.push({ code: "FEED_HIT_NOT_CHECKED", severity: "info", params: { host } });
  }

  // 4b. What the page says -----------------------------------------------
  // Only for a page that was actually opened: silence from a page nobody read
  // is not evidence about it.
  if (page.reached) {
    const phrases = detectScamPhrases(page.text);
    if (phrases.length > 0) {
      signals.push({ code: "CONTENT_SCAM_PHRASES", severity: "medium", params: { phrase: phrases[0] } });
    }
    const namedBrand = brandInTitle(page.title, host);
    if (namedBrand) {
      signals.push({ code: "CONTENT_BRAND_TITLE", severity: "medium", params: { brand: namedBrand } });
    }
    // Moroccan brands, from the list built against each brand's own domains.
    // A brand whose domain we have only seen through DNS could be wrong about
    // which domain is really theirs, so it weighs less than one we read.
    const moroccan = moroccanBrandInTitle(page.title, host);
    if (moroccan && moroccan.name !== namedBrand) {
      signals.push({
        code: "CONTENT_BRAND_TITLE",
        severity: moroccan.confidence === "dns-only" ? "low" : "medium",
        params: { brand: moroccan.name },
      });
    }
    if (detectUrgencyDemand(page.text)) {
      signals.push({ code: "CONTENT_URGENCY_DEMAND", severity: "medium" });
    }
    if (page.hiddenEmbed) {
      signals.push({ code: "CONTENT_HIDDEN_EMBED", severity: "high" });
    }
    if (page.offsitePayment) {
      signals.push({ code: "CONTENT_OFFSITE_PAYMENT", severity: "low" });
    }
    // An address on its own is context and weighs nothing: exchange pages and
    // block explorers are full of them. It becomes a finding only with the
    // behaviour that asks someone to send money to it.
    const wallets = detectWalletAddresses(page.text);
    if (wallets.length > 0) {
      const demand = detectWalletDemand(page.text);
      if (demand) {
        signals.push({
          code: "CONTENT_WALLET_DEPOSIT",
          severity: "high",
          params: { chain: wallets[0].chain, demand },
        });
      } else {
        signals.push({ code: "CONTENT_WALLET_ADDRESS", severity: "info", params: { chain: wallets[0].chain } });
      }
    }
    const proofAsk = detectProofAsk(page.text);
    if (proofAsk) {
      signals.push({ code: proofAsk.code, severity: "proof", params: { detail: proofAsk.detail } });
    }
    const pageBrand = namedBrand ?? typosquatBrand(host);
    const offsite = offsiteFormFinding(formsInPage(page.html ?? "", url), host, pageBrand);
    if (offsite) {
      signals.push({
        code: offsite.proof ? "CONTENT_FORM_OFFSITE_BRAND" : "CONTENT_FORM_OFFSITE",
        severity: offsite.proof ? "proof" : offsite.hasPassword ? "high" : "medium",
        params: { host: offsite.host },
      });
    }
    const support = detectRemoteAccessSupport(page.text);
    if (support) {
      signals.push({ code: "CONTENT_TECH_SUPPORT", severity: "high", params: { tool: support } });
    }
    if (isFreeHost(host)) {
      // Measured on the 438-row set: a page on free hosting was a scam 11 times
      // and a legitimate site 0 times, so it carries a suspicion weight of its
      // own instead of sitting below the threshold.
      signals.push({ code: "CONTENT_FREE_HOST", severity: "medium" });
      // A free-hosted page asking for a password is a known phishing shape: a
      // real business on free hosting uses the hoster's own login, and a
      // phishing kit dropped on a throwaway subdomain does not.
      if (page.passwordField) {
        signals.push({ code: "CONTENT_FREE_HOST_CREDENTIALS", severity: "high", params: { host: registrableDomain(host) } });
      }
    }
  }

  // 4c. Age and imitation, together --------------------------------------
  // A nine-day-old domain that is a personal blog is not a scam. A nine-day-old
  // domain whose title says Chase is. Neither fact carries that on its own, so
  // the pair is its own finding rather than a nudge to the score.
  const imitates = signals.some((signal) => signal.code === "BRAND_IMPERSONATION");
  const young = signals.some((signal) => signal.code === "DOMAIN_AGE_NEW" || signal.code === "CERT_AGE_NEW");
  if (disposableNs && (imitates || young)) {
    signals.push({ code: "HOSTING_DISPOSABLE", severity: "medium", params: { nameserver: disposableNs } });
  }
  if (imitates && young) {
    const ageSignal = signals.find((signal) => signal.code === "DOMAIN_AGE_NEW" || signal.code === "CERT_AGE_NEW");
    signals.push({
      code: "NEW_AND_IMITATING",
      severity: "high",
      params: { ...(ageSignal?.params ?? {}) },
    });
  }

  // 4d. A domain we have proven belongs to a brand does not need a body -------
  // The ownership proof is the evidence: it required a redirect to the brand's
  // primary domain, an address in their space, their nameservers, or an
  // organisation-validated certificate in their name. A page we could not read on
  // such a domain is not unknown; it is the brand's own site and we could not read
  // it today. A domain that merely resembles a brand never reaches this: it has no
  // ownership proof, so it goes through the full check.
  if (ownedBrand && !page.reached && !feedHit) {
    signals.push({ code: "OWNED_DOMAIN_NOT_READ", severity: "info", params: { brand: ownedBrand } });
    return { signals, verdict: "safe", riskScore: 0, sourcesChecked, sourcesFailed };
  }

  // 5. Verdict -----------------------------------------------------------
  if (signals.length === 0) signals.push({ code: "NO_SIGNALS", severity: "info" });

  let { verdict, riskScore } = decideVerdict(signals, page.reached, sourcesFailed);

  // A feed hit we could not check is not a clean result and it is not an
  // accusation either: it is a link we could not open where it was stored.
  if (feedHitUnchecked) {
    verdict = "unknown";
    riskScore = null;
  }
  // A file on a host we know nothing about is never called safe: the file was
  // not read and the host gives us nothing to stand on.
  if (page.reached && page.fileKind) {
    const hostKnown = Boolean(ownedBrand) || (options.domainAgeDays !== null && options.domainAgeDays >= 365);
    if (!hostKnown && verdict === "safe") {
      verdict = "unknown";
      riskScore = null;
    }
  }
  // A wall is not content. If nothing else was found, the honest answer is that
  // the body could not be read. A domain we have proven belongs to the brand is
  // the exception: the ownership is the evidence, not the body.
  if (page.reached && page.wall && verdict === "safe" && !ownedBrand) {
    verdict = "unknown";
    riskScore = null;
  }

  return { signals, verdict, riskScore, sourcesChecked, sourcesFailed, redirects: page.redirects };
}

export { detectWalletAddresses, detectWalletDemand, firstWalletAddress } from "./src/lib/wallet.js";

export { GOVERNMENT_BRANDS, isGovernmentBrand } from "./src/lib/government-brands.js";

export { detectProofAsk } from "./src/lib/proof-asks.js";
