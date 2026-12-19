import "dotenv/config";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import express from "express";
import { createHash } from "node:crypto";

// ---------------------------------------------------------------------
// Secure Supabase Backend Client
// ---------------------------------------------------------------------

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const supabaseServiceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

let supabaseAdminClient: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient {
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    throw new Error(
      "Supabase backend configuration is missing. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the server environment."
    );
  }

  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(
      supabaseUrl,
      supabaseServiceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false
        },
        global: {
          headers: {
            "X-Client-Info": "sussbury-backend"
          }
        }
      }
    );
  }

  return supabaseAdminClient;
}

import { checkMessage } from "./src/lib/message-check.js";
import { chainsMatching } from "./src/lib/wallet.js";
import { regressions, verifyBrandDomains } from "./src/lib/brand-verification.js";
import { analyzeUrlSignals, assertPublicHost, detectWalletDemand, firstWalletAddress, registrableDomain, threatLookupKeys, type Signal, type SignalReport } from "./signals.js";
import { buildBloom, serializeBloom } from "./src/lib/bloom.js";
import { canFileReport, formatMoneyTarget, isReportReason, readMoneyTarget } from "./src/lib/money-target.js";
import { renderReportPage } from "./src/lib/public-report-page.js";
import { whoisCreationDate } from "./domain-age.js";
import { isThreatTableStale, parseDohAnswer, parseFeed, type ThreatLookup } from "./ingest.js";


async function authenticateUser(req: any, res: any): Promise<any | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ success: false, message: "Authorization header is missing." });
    return null;
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    res.status(401).json({ success: false, message: "Bearer token is malformed." });
    return null;
  }

  const accessToken = parts[1];
  try {
    const supabase = getSupabaseAdmin();
    const { data: { user }, error } = await supabase.auth.getUser(accessToken);

    if (error || !user) {
      res.status(401).json({ success: false, message: "Invalid or expired token." });
      return null;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      res.status(403).json({ success: false, message: "User profile not found." });
      return null;
    }

    return user;
  } catch (err) {
    res.status(401).json({ success: false, message: "Authentication failed." });
    return null;
  }
}

async function markScanAsFailed(scanId: string, errorType: string) {
  try {
    const supabase = getSupabaseAdmin();
    await supabase
      .from("scan_history")
      .update({
        processing_status: "failed",
        processed_at: new Date().toISOString(),
        processing_error: errorType
      })
      .eq("id", scanId);
  } catch (err) {
    console.error("[Sussbury Mark Failed Error]:", err);
  }
}

// ---------------------------------------------------------------------
// Request guards: signed-in user, per-IP rate limiting
// ---------------------------------------------------------------------

async function requireAuthenticatedUser(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const user = await authenticateUser(req, res);
  if (!user) return; // authenticateUser already sent the error response
  (req as any).user = user;
  next();
}

interface RateLimiterOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
}

function createRateLimiter({ windowMs, max, keyPrefix }: RateLimiterOptions) {
  // The count lives in Postgres, not in the process: a serverless function that
  // keeps its own tally gives every instance its own ceiling, which is no ceiling
  // at all. The write is one upsert on a two-column primary key, and the daily
  // cron deletes windows older than an hour, so the table never grows.
  const local = new Map<string, { count: number; resetTime: number }>();

  return async function rateLimit(req: express.Request, res: express.Response, next: express.NextFunction) {
    const forwarded = req.headers["x-forwarded-for"];
    const chain = (Array.isArray(forwarded) ? forwarded.join(",") : forwarded ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    // Vercel writes x-real-ip at the edge from the connection it accepted, so
    // the caller cannot choose it. X-Forwarded-For is a list the caller can
    // start themselves, so it is only the fallback, and then the left-most entry:
    // that is the client as the edge saw it. The right-most entry is the hop
    // nearest us, which is the platform, and keying on it would put every caller
    // in one bucket.
    const realIp = String(req.headers["x-real-ip"] ?? "").trim();
    const ip = realIp || chain[0] || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const windowStart = new Date(Math.floor(now / windowMs) * windowMs);
    const key = `${keyPrefix}:${ip}`;

    let count: number | null = null;
    try {
      const { data, error } = await getSupabaseAdmin().rpc("rate_limit_hit", {
        p_bucket: key,
        p_window_start: windowStart.toISOString(),
      });
      if (!error && typeof data === "number") count = data;
    } catch {
      count = null;
    }

    if (count === null) {
      // The counter is a guard, not the product: if the database will not take
      // the write, fall back to counting in this process rather than refusing
      // every request.
      const entry = local.get(key);
      if (!entry || entry.resetTime <= now) {
        local.set(key, { count: 1, resetTime: now + windowMs });
        count = 1;
      } else {
        entry.count += 1;
        count = entry.count;
      }
      if (local.size > 5000) {
        for (const [entryKey, value] of local) if (value.resetTime <= now) local.delete(entryKey);
      }
    }

    if (count > max) {
      res.setHeader("Retry-After", String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ success: false, message: "Too many requests. Try again in a minute." });
    }
    next();
  };
}


// ---------------------------------------------------------------------
// Domain registration age via RDAP (real data only)
// ---------------------------------------------------------------------

export type DomainAgeLookup = {
  status: "known" | "unknown";
  domain: string;
  ageDays?: number;
  registeredAt?: string;
  source: string;
  reason?: string;
};

const domainAgeCache = new Map<string, { value: DomainAgeLookup; expiresAt: number }>();

// Sussbury's own threat table. One indexed lookup, no third party in the scan
// path, and a table that is too old is reported as stale rather than trusted.
// The feeds we currently run, cached briefly: a lookup must not consult a
// source that has been switched off, and a scan should not pay a query for it.
let enabledCache: { names: string[]; expiresAt: number } | null = null;
const ENABLED_TTL_MS = 5 * 60 * 1000;

async function enabledSourceNames(): Promise<string[]> {
  if (enabledCache && enabledCache.expiresAt > Date.now()) return enabledCache.names;
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("threat_sources").select("name").eq("enabled", true);
    if (error) throw new Error(error.message);
    const names = (data ?? []).map((row: any) => String(row.name));
    enabledCache = { names, expiresAt: Date.now() + ENABLED_TTL_MS };
    return names;
  } catch (error: any) {
    console.error("[Sussbury Enabled Sources Error]:", error?.message || error);
    return enabledCache?.names ?? [];
  }
}

async function lookupThreatTable(url: string, host: string): Promise<ThreatLookup> {
  try {
    const supabase = getSupabaseAdmin();
    const { data: lastRun, error: runError } = await supabase
      .from("threat_feed_runs")
      .select("finished_at")
      .eq("ok", true)
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (runError) throw new Error(runError.message);
    if (isThreatTableStale(lastRun?.finished_at)) return { status: "stale" };

    // Only feeds we currently run may produce a verdict. Without this, a feed
    // switched off for its licence kept answering lookups from the rows it had
    // already written, which is exactly the thing switching it off is meant to
    // stop.
    const enabled = await enabledSourceNames();
    if (enabled.length === 0) return { status: "unavailable" };

    const { data: hit, error: hitError } = await supabase
      .from("threat_entries")
      .select("source")
      .in("entry", threatLookupKeys(url, host))
      .in("source", enabled)
      .limit(1)
      .maybeSingle();
    if (hitError) throw new Error(hitError.message);
    return hit ? { status: "hit", source: hit.source } : { status: "clean" };
  } catch (error: any) {
    console.error("[Sussbury Threat Table Error]:", error?.message || error);
    return { status: "unavailable" };
  }
}

// Cloudflare DNS-over-HTTPS, cached per host: a name that does not resolve is
// worth saying out loud, and the answer does not change minute to minute.
const DNS_TIMEOUT_MS = 4000;
const DNS_TTL_MS = 6 * 60 * 60 * 1000;
const dnsCache = new Map<string, { value: "resolves" | "no-record" | "unknown"; expiresAt: number }>();

async function lookupDns(host: string): Promise<"resolves" | "no-record" | "unknown"> {
  const cached = dnsCache.get(host);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  let value: "resolves" | "no-record" | "unknown" = "unknown";
  try {
    const response = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
      { headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(DNS_TIMEOUT_MS) },
    );
    if (response.ok) value = parseDohAnswer(await response.json());
  } catch (error: any) {
    console.warn("[Sussbury DNS lookup failed]:", error?.message || error);
  }
  dnsCache.set(host, { value, expiresAt: Date.now() + DNS_TTL_MS });
  return value;
}
const DOMAIN_AGE_HIT_TTL_MS = 24 * 60 * 60 * 1000;
const DOMAIN_AGE_MISS_TTL_MS = 60 * 60 * 1000;
const DOMAIN_AGE_TIMEOUT_MS = 5000;

// IANA publishes the RDAP service for every TLD. Resolving the TLD here means
// we query the registry that owns the domain directly, instead of depending on
// a third-party redirector.
const RDAP_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";
const RDAP_BOOTSTRAP_TTL_MS = 24 * 60 * 60 * 1000;
let rdapBootstrapCache: { services: Map<string, string>; expiresAt: number } | null = null;

/**
 * What a scan is allowed to remember.
 *
 * The URL a person checks can be intimate: a clinic page, a dating profile, a
 * bank login. The host and the path are what makes a check recognisable later;
 * the query string is where the intimate part usually sits, so it is dropped
 * before the row is written rather than deleted ninety days later. A message is
 * capped, because it is the person's own words and we only need enough to
 * recognise the check.
 */
export function sanitizePreview(contentType: string, value: string): string {
  const trimmed = (value || "").trim();
  if (contentType === "url") {
    try {
      const parsed = new URL(trimmed);
      const hostAndPath = `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
      return hostAndPath.slice(0, 200);
    } catch {
      return trimmed.split("?")[0].split("#")[0].slice(0, 200);
    }
  }
  return trimmed.slice(0, 200);
}

function normalizeDomain(input: string): string | null {
  const candidate = input.trim().toLowerCase().replace(/\.$/, "");
  if (!candidate || candidate.length > 253) return null;
  const valid = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(candidate);
  return valid ? candidate : null;
}

async function getRdapServices(signal: AbortSignal): Promise<Map<string, string>> {
  if (rdapBootstrapCache && rdapBootstrapCache.expiresAt > Date.now()) {
    return rdapBootstrapCache.services;
  }

  const response = await fetch(RDAP_BOOTSTRAP_URL, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new Error(`RDAP bootstrap responded with HTTP ${response.status}`);
  }

  const payload: any = await response.json();
  const services = new Map<string, string>();

  for (const service of payload?.services ?? []) {
    const tlds: string[] = Array.isArray(service?.[0]) ? service[0] : [];
    const urls: string[] = Array.isArray(service?.[1]) ? service[1] : [];
    const base = urls.find((url) => url.startsWith("https://")) ?? urls[0];
    if (!base) continue;
    const normalizedBase = base.endsWith("/") ? base : `${base}/`;
    for (const tld of tlds) {
      services.set(String(tld).toLowerCase(), normalizedBase);
    }
  }

  rdapBootstrapCache = { services, expiresAt: Date.now() + RDAP_BOOTSTRAP_TTL_MS };
  return services;
}

function parseRdapAge(domain: string, payload: any): DomainAgeLookup {
  const events: any[] = Array.isArray(payload?.events) ? payload.events : [];
  const registration = events.find((event) => event?.eventAction === "registration" && event?.eventDate);
  if (!registration) throw new Error("RDAP response has no registration event");
  const registeredAt = new Date(registration.eventDate);
  if (Number.isNaN(registeredAt.getTime())) throw new Error("RDAP registration date could not be parsed");
  const ageDays = Math.max(0, Math.floor((Date.now() - registeredAt.getTime()) / 86400000));
  const result: DomainAgeLookup = {
    status: "known",
    domain,
    ageDays,
    registeredAt: registeredAt.toISOString(),
    source: "RDAP",
  };
  domainAgeCache.set(domain, { value: result, expiresAt: Date.now() + DOMAIN_AGE_HIT_TTL_MS });
  return result;
}

async function lookupDomainAge(host: string): Promise<DomainAgeLookup> {
  // RDAP answers about a registrable domain, not about a host. Asking a registry
  // about paypal-secure-login.verify-account.info is a 400 by design; the
  // question is about verify-account.info.
  const domain = registrableDomain(host);
  const cached = domainAgeCache.get(domain);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOMAIN_AGE_TIMEOUT_MS);

  try {
    const services = await getRdapServices(controller.signal);
    const tld = domain.split(".").pop() ?? "";
    const baseUrl = services.get(tld);
    if (!baseUrl) {
      throw new Error(`No RDAP service is registered for .${tld}`);
    }

    const response = await fetch(`${baseUrl}domain/${encodeURIComponent(domain)}`, {
      headers: { Accept: "application/rdap+json, application/json" },
      signal: controller.signal,
      redirect: "follow",
    });

    if (!response.ok) {
      // A registry that does not answer, or answers 400 for a shape it does not
      // accept, is not the end: rdap.org is a public front door that resolves the
      // registry itself. One retry, then the answer is honestly unknown.
      const fallback = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
        headers: { Accept: "application/rdap+json, application/json" },
        signal: controller.signal,
        redirect: "follow",
      });
      if (!fallback.ok) throw new Error(`RDAP responded with HTTP ${response.status}`);
      return parseRdapAge(domain, await fallback.json());
    }

    return parseRdapAge(domain, await response.json());
  } catch (error: any) {
    // RDAP has nothing for this TLD (no service is registered for .ma, for
    // one), so ask the registry's WHOIS before giving up. It returns the real
    // registration date, which is the same fact RDAP would have given.
    const whoisRegisteredAt = await whoisCreationDate(domain);
    if (whoisRegisteredAt) {
      const registeredAt = new Date(whoisRegisteredAt);
      const result: DomainAgeLookup = {
        status: "known",
        domain,
        ageDays: Math.max(0, Math.floor((Date.now() - registeredAt.getTime()) / 86400000)),
        registeredAt: registeredAt.toISOString(),
        source: "WHOIS",
      };
      domainAgeCache.set(domain, { value: result, expiresAt: Date.now() + DOMAIN_AGE_HIT_TTL_MS });
      return result;
    }

    // Never invent an age: report the signal as unknown.
    const result: DomainAgeLookup = {
      status: "unknown",
      domain,
      source: "RDAP",
      reason: error?.name === "AbortError" ? "RDAP lookup timed out" : (error?.message || "RDAP lookup failed"),
    };
    domainAgeCache.set(domain, { value: result, expiresAt: Date.now() + DOMAIN_AGE_MISS_TTL_MS });
    return result;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------
// Server Setup
// ---------------------------------------------------------------------

// The API as an Express app, so the same routes run in two places: the local
// dev server below, and the Vercel function in api/index.ts, which calls this
// and hands it the request. Nothing here listens on a port or serves files.
export function createApiApp(options: { parseJson?: boolean } = {}): express.Express {
  const app = express();

  // JSON parsing and CORS headers.
  // Only origins listed in CORS_ALLOWED_ORIGINS get CORS headers. With the
  // variable unset, browsers on other origins are refused: the app itself is
  // served from this same origin, so it needs nothing.
  if (options.parseJson !== false) {
    app.use(express.json({ limit: "512kb" }));
  }
  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowedOrigins.length === 0) {
    console.warn("[CORS] CORS_ALLOWED_ORIGINS is not set. Cross-origin browser calls will be refused.");
  }

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-API-Key, Authorization");
    }
    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    next();
  });

  // Coarse per-IP ceiling for every API route; individual routes add stricter
  // limits below.
  const publicLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120, keyPrefix: "api" });
  app.use("/api", publicLimiter);

  app.get("/api/v1/system/supabase-health", async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();

      const { error } = await supabase
        .from("scan_history")
        .select("id")
        .limit(1);

      if (error) {
        console.error("[Supabase Health Error]:", error.message);

        return res.status(500).json({
          success: false,
          service: "supabase",
          status: "unavailable",
          message: "Supabase connection failed."
        });
      }

      return res.json({
        success: true,
        service: "supabase",
        status: "connected"
      });
    } catch (error: any) {
      console.error(
        "[Supabase Configuration Error]:",
        error?.message || error
      );

      return res.status(500).json({
        success: false,
        service: "supabase",
        status: "not_configured",
        message:
          "Supabase backend environment variables are missing."
      });
    }
  });

  // The owner dashboard. Owner-only is decided here, on the server, from the
  // profile row and an optional allowlist of emails; the client cannot ask for
  // it any other way, and the service key never leaves this process.
  app.get("/api/v1/owner/dashboard", async (req, res) => {
    const user = await authenticateUser(req, res);
    if (!user) return;

    try {
      const supabase = getSupabaseAdmin();
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      const allowlist = (process.env.OWNER_EMAILS ?? "")
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
      // From the verified token. The profile row carries an email column too,
      // and the account it belongs to can write it, so an allowlist read from
      // there is an allowlist the account can join.
      const email = String(user.email ?? "").toLowerCase();
      // Fail closed: an empty allowlist used to mean "any admin is an owner",
      // which is the whole of the check when nobody sets the variable.
      const isOwner = profile?.role === "admin" && allowlist.length > 0 && allowlist.includes(email);
      if (!isOwner) {
        return res.status(403).json({ success: false, message: "Not available for this account." });
      }

      const requested = Number(req.query.days ?? 14);
      const days = Math.min(90, Math.max(7, Number.isFinite(requested) ? requested : 14));
      const brand = String(req.query.brand ?? "").trim().slice(0, 80) || null;
      const { data, error } = await supabase.rpc("dashboard_owner", { p_days: days, p_brand: brand });
      if (error) throw new Error(error.message);
      return res.json({ success: true, ...(data as object) });
    } catch (error: any) {
      console.error("[Sussbury Dashboard]:", error?.message || error);
      return res.status(503).json({ success: false, message: "The figures could not be read right now." });
    }
  });

  // The offline copy: every known-bad host, packed into a Bloom filter so a
  // phone can keep it. Built once per feed version per running instance.
  let offlineFilter: { version: string; count: number; bytes: Uint8Array } | null = null;

  app.get("/api/v1/threat-filter", async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data: run } = await supabase
        .from("threat_feed_runs")
        .select("finished_at")
        .eq("ok", true)
        .order("finished_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const version = (run?.finished_at ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10);

      if (!offlineFilter || offlineFilter.version !== version) {
        const { data: hosts, error } = await supabase.rpc("threat_hosts");
        if (error) throw new Error(error.message);
        const list = String(hosts ?? "").split("\n").filter(Boolean);
        if (list.length === 0) throw new Error("empty threat table");
        const filter = buildBloom(list, 0.01);
        offlineFilter = { version, count: filter.count, bytes: serializeBloom(filter) };
      }

      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.setHeader("X-Filter-Version", offlineFilter.version);
      res.setHeader("X-Filter-Count", String(offlineFilter.count));
      return res.send(Buffer.from(offlineFilter.bytes));
    } catch (error: any) {
      console.error("[Sussbury Offline Filter]:", error?.message || error);
      return res.status(503).json({ success: false, message: "The offline copy is not available right now." });
    }
  });

  // Reports against a phone number or a bank account, before someone sends
  // money. The wording is the feature: a count and dates, never a verdict on a
  // person. The reporter's identity is hashed for the rate limit and never
  // stored or shown.
  const moneyLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 60, keyPrefix: "money" });

  const reporterKeyFor = (userId: string): string =>
    createHash("sha256")
      .update(`${userId}:${process.env.MONEY_REPORT_PEPPER ?? ""}`)
      .digest("hex")
      .slice(0, 32);

  app.post("/api/v1/money/check", moneyLimiter, async (req, res) => {
    if (!(process.env.MONEY_REPORT_PEPPER ?? "").trim()) {
      console.error("[Sussbury Money] MONEY_REPORT_PEPPER is not set; reports are refused rather than hashed with a guessable salt.");
      return res.status(503).json({ success: false, message: "Reports are not available right now." });
    }
    const user = await authenticateUser(req, res);
    if (!user) return;

    const target = readMoneyTarget(String(req.body?.value ?? ""));
    if (!target) {
      return res.status(400).json({
        success: false,
        message: "Enter a Moroccan phone number or a 24-digit account number.",
      });
    }

    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.rpc("money_report_summary", { p_value: target.value });
      if (error) throw new Error(error.message);
      const summary = (data ?? {}) as { count?: number; first?: string; last?: string; reasons?: Record<string, number> };
      return res.json({
        success: true,
        kind: target.kind,
        value: target.value,
        display: formatMoneyTarget(target),
        reports: {
          count: Number(summary.count ?? 0),
          firstAt: summary.first ?? null,
          lastAt: summary.last ?? null,
          reasons: summary.reasons ?? {},
        },
      });
    } catch (error: any) {
      console.error("[Sussbury Money Check]:", error?.message || error);
      return res.status(503).json({ success: false, message: "The check could not run. Try again in a moment." });
    }
  });

  app.post("/api/v1/money/report", moneyLimiter, async (req, res) => {
    if (!(process.env.MONEY_REPORT_PEPPER ?? "").trim()) {
      console.error("[Sussbury Money] MONEY_REPORT_PEPPER is not set; the report was refused.");
      return res.status(503).json({ success: false, message: "Reports are not available right now." });
    }
    const user = await authenticateUser(req, res);
    if (!user) return;

    const target = readMoneyTarget(String(req.body?.value ?? ""));
    const reason = String(req.body?.reason ?? "");
    if (!target) {
      return res.status(400).json({ success: false, message: "Enter a Moroccan phone number, a 24-digit account number or a link." });
    }
    if (!isReportReason(reason)) {
      return res.status(400).json({ success: false, message: "Choose one of the listed reasons." });
    }

    try {
      const supabase = getSupabaseAdmin();
      const reporter = reporterKeyFor(user.id);
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: recent, error: recentError } = await supabase.rpc("money_reports_recent", {
        p_reporter: reporter,
        p_since: since,
      });
      if (recentError) throw new Error(recentError.message);
      if (!canFileReport(Number(recent ?? 0))) {
        return res.status(429).json({
          success: false,
          message: "You have filed several reports today. Try again tomorrow.",
        });
      }

      const { error: insertError } = await supabase.from("money_reports").insert({
        target_kind: target.kind,
        target_value: target.value,
        reason,
        reporter_key: reporter,
      });
      // One account, one report per value. The unique index is the rule; a
      // second attempt is not an error the person needs to see.
      if (insertError && (insertError as any).code === "23505") {
        return res.status(200).json({ success: true, already: true, kind: target.kind, value: target.value, display: formatMoneyTarget(target) });
      }
      if (insertError) throw new Error(insertError.message);

      return res.status(201).json({ success: true, kind: target.kind, value: target.value, display: formatMoneyTarget(target) });
    } catch (error: any) {
      console.error("[Sussbury Money Report]:", error?.message || error);
      return res.status(503).json({ success: false, message: "The report could not be saved. Try again in a moment." });
    }
  });

  // Off unless someone turns it on, on purpose. A public page that attaches a
  // report count to a phone number or an account is a claim about an
  // identifiable person, and until the legal question is settled it does not
  // reach the open web.
  const publicReportsEnabled = (): boolean => (process.env.PUBLIC_REPORTS ?? "").trim().toLowerCase() === "on";
  // A second switch, because existing and being indexable are two decisions.
  // The pages stay out of search engines until someone says the legal question
  // is settled.
  const publicReportsIndexable = (): boolean =>
    publicReportsEnabled() && (process.env.PUBLIC_REPORTS_INDEX ?? "").trim().toLowerCase() === "on";

  const originOf = (req: any): string => {
    // The canonical address is configured, not read from the request: a host
    // header anyone can send must not decide what a search engine indexes.
    return (process.env.PUBLIC_ORIGIN ?? "").trim() || "https://sussbury.vercel.app";
  };

  // Every page that has something on it, one entry each. This is how the pages
  // get found at all, so it is built from the reports themselves and never from
  // a list someone has to remember to update.
  const renderSitemap = async (req: any, res: any) => {
    if (!publicReportsIndexable()) {
      return res
        .status(200)
        .type("application/xml")
        .send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
    }
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from("money_reports")
        .select("target_value, created_at")
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw new Error(error.message);
      const latest = new Map<string, string>();
      for (const row of data ?? []) {
        const value = String((row as any).target_value ?? "");
        if (!value || latest.has(value)) continue;
        latest.set(value, String((row as any).created_at ?? ""));
      }
      const origin = originOf(req);
      const xmlEscape = (input: string) =>
        input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const urls = [...latest.entries()]
        .map(([value, at]) => {
          const lastmod = at ? new Date(at).toISOString().slice(0, 10) : "";
          return `<url><loc>${xmlEscape(`${origin}/r/${encodeURIComponent(value)}`)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
        })
        .join("");
      res
        .status(200)
        .type("application/xml")
        .setHeader("Cache-Control", "public, max-age=300, s-maxage=900")
        .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
    } catch (error: any) {
      console.error("[Sussbury Sitemap]:", error?.message || error);
      res.status(503).type("text/plain").send("sitemap unavailable");
    }
  };

  app.get("/sitemap.xml", (req, res) => renderSitemap(req, res));

  // The public page for one value: real HTML, rendered here, with a title and a
  // description, because this page exists to be found.
  const renderPublicReport = async (rawValue: string, req: any, res: any) => {
    if (!publicReportsEnabled()) {
      return res
        .status(404)
        .type("html")
        .setHeader("X-Robots-Tag", "noindex, nofollow")
        .send(
          `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>غير متاح | سوسبري</title>` +
            `<meta name="robots" content="noindex,nofollow"></head><body style="font-family:system-ui;padding:40px;max-width:640px;margin:0 auto">` +
            `<h1 style="font-size:20px">هذه الصفحة غير متاحة</h1><p>صفحات البلاغات العامة غير مفعّلة.</p><p><a href="/">سوسبري</a></p></body></html>`,
        );
    }
    const target = readMoneyTarget(String(rawValue ?? ""));
    const notFound = (message: string) =>
      res.status(404).type("html").send(
        `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${message} | سوسبري</title>` +
          `<meta name="robots" content="noindex"></head><body style="font-family:system-ui;padding:40px;max-width:640px;margin:0 auto">` +
          `<h1 style="font-size:20px">${message}</h1><p><a href="/">سوسبري</a></p></body></html>`,
      );
    if (!target) return notFound("هذه القيمة ليست رقماً ولا حساباً ولا رابطاً");

    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase.rpc("money_report_summary", { p_value: target.value });
      if (error) throw new Error(error.message);
      const summary = (data ?? {}) as { count?: number; first?: string; last?: string; reasons?: Record<string, number> };
      const origin = originOf(req);
      return res
        .status(200)
        .type("html")
        .setHeader("Cache-Control", "public, max-age=60, s-maxage=300")
        .send(
          renderReportPage({
            value: target.value,
            display: formatMoneyTarget(target),
            kind: target.kind,
            summary: {
              count: Number(summary.count ?? 0),
              firstAt: summary.first ?? null,
              lastAt: summary.last ?? null,
              reasons: summary.reasons ?? {},
            },
            origin,
            indexable: publicReportsIndexable(),
          }),
        );
    } catch (error: any) {
      console.error("[Sussbury Public Report]:", error?.message || error);
      return notFound("تعذر عرض هذه الصفحة الآن");
    }
  };

  app.get("/r/:value", (req, res) => renderPublicReport(String(req.params?.value ?? ""), req, res));
  // Vercel sends the clean address here through a rewrite; the value travels in
  // the query so the page keeps its path on the way in.
  app.get("/", (req, res, next) => {
    if (req.query?.page === "report") return renderPublicReport(String(req.query?.value ?? ""), req, res);
    if (req.query?.page === "sitemap") return renderSitemap(req, res);
    return next();
  });

  // Real Sussbury scan pipeline: URL scan endpoint
  // URL scan. Deterministic: blocklists, domain age, redirects, TLS and page
  // content. No model is involved, and the verdict is the merge of the signals
  // that actually ran.
  app.post("/api/v1/scans/analyze", async (req, res) => {
    // A system scan is the project measuring a site on its own account, with
    // no user behind it. It carries the ingest secret and no user reference.
    const systemSecrets = [
      // A dedicated secret. The service role key used to be accepted here too,
      // which meant the one credential that can write anything also unlocked
      // the system-scan path.
      process.env.SYSTEM_SCAN_SECRET?.trim(),
    ].filter((value): value is string => Boolean(value));
    const presented = String(req.headers["x-sussbury-system"] ?? "");
    const systemRequest = presented.length > 0 && systemSecrets.includes(presented);

    let user: any = null;
    if (!systemRequest) {
      user = await authenticateUser(req, res);
      if (!user) return;
    }
    const scanSource: "user" | "system" = systemRequest ? "system" : "user";

    // One account, so many scans an hour. The IP limiter above is shared by
    // everyone behind one carrier NAT; this is the account's own budget.
    if (user?.id) {
      try {
        const windowStart = new Date(Math.floor(Date.now() / 3600000) * 3600000).toISOString();
        const { data, error } = await getSupabaseAdmin().rpc("rate_limit_hit", {
          p_bucket: `scan:${user.id}`,
          p_window_start: windowStart,
        });
        if (!error && typeof data === "number" && data > 120) {
          return res.status(429).json({ success: false, message: "Too many checks in an hour. Try again in a while." });
        }
      } catch (limitError: any) {
        console.error("[Sussbury Scan Limit]:", limitError?.message || limitError);
      }
    }

    const { contentType, content, language = "en" } = req.body ?? {};

    if (contentType === "wallet") {
      // A wallet address is not a page. There is no host to fetch, no title to
      // read and no registration date to look up, so the honest answer is a
      // short one: what the address is, what can be known about it, and what
      // cannot. Saying "safe" or "dangerous" here would be a guess dressed as a
      // measurement.
      const pasted = String(content ?? "").trim();
      // A bare address is judged on the whole string, not on a fragment of it, so
      // a malformed address is reported as malformed rather than reclassified as
      // another chain's shape.
      const looksLikeAddress = /^[A-Za-z0-9]+$/.test(pasted) && pasted.length >= 20;
      const chains = looksLikeAddress ? chainsMatching(pasted) : [];
      if (looksLikeAddress && chains.length === 0) {
        return res.status(400).json({
          success: false,
          message: "That looks like a wallet address but its length or characters do not match any chain we know. Check for a missing or extra character.",
        });
      }
      if (chains.length > 1) {
        return res.json({
          success: true,
          scan: { id: "", contentType: "wallet", verdict: "unknown", threatType: "none", riskLevel: "medium", riskScore: null,
            explanation: "WALLET_ADDRESS_AMBIGUOUS", processingStatus: "completed", processedAt: new Date().toISOString(), createdAt: new Date().toISOString() },
          evidence: { signals: [{ code: "WALLET_ADDRESS_AMBIGUOUS", severity: "info", params: { chains: chains.join(", ") } }], sourcesChecked: ["format"], sourcesFailed: [] },
        });
      }
      const wallet = firstWalletAddress(pasted);
      if (!wallet) {
        return res.status(400).json({ success: false, message: "That does not look like a wallet address." });
      }
      const demand = detectWalletDemand(pasted);
      const signals: Signal[] = [{ code: "WALLET_ADDRESS_FORMAT", severity: "info", params: { chain: wallet.chain } }];
      if (demand) signals.push({ code: "CONTENT_WALLET_DEPOSIT", severity: "high", params: { chain: wallet.chain, demand } });
      else signals.push({ code: "WALLET_NO_REPUTATION", severity: "info" });
      const verdict = demand ? "suspicious" : "unknown";

      const supabase = getSupabaseAdmin();
      let scanId = "";
      try {
        const { data } = await supabase
          .from("scan_history")
          .insert({
            user_id: user?.id ?? null,
            source: scanSource,
            content_type: "crypto_wallet",
            content_preview: sanitizePreview("wallet", wallet.address),
            verdict,
            threat_type: "none",
            risk_level: verdict === "unknown" ? "medium" : "medium",
            explanation: signals.map((signal) => signal.code).join("; "),
            language_detected: "en",
            risk_score: demand ? 40 : 0,
            confidence_score: 0,
            processing_status: "completed",
            processed_at: new Date().toISOString(),
            processing_error: null,
          })
          .select("id")
          .single();
        scanId = data?.id ?? "";
      } catch (dbErr: any) {
        console.error("[Sussbury Scan Record Failed]:", dbErr?.message || dbErr);
      }

      return res.json({
        success: true,
        scan: {
          id: scanId,
          contentType: "wallet",
          verdict,
          threatType: "none",
          riskLevel: "medium",
          riskScore: demand ? 40 : null,
          explanation: signals.map((signal) => signal.code).join("; "),
          processingStatus: "completed",
          processedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
        evidence: { signals, sourcesChecked: ["format"], sourcesFailed: [], wallet },
      });
    }

    if (contentType === "message") {
      // A pasted message is read whole, so unlike a link there is nothing left
      // unverified: the answer is about what the words ask for.
      const pasted = String(content ?? "").trim();
      if (!pasted) {
        return res.status(400).json({ success: false, message: "Paste the message you want checked." });
      }
      if (pasted.length > 5000) {
        return res.status(400).json({ success: false, message: "That message is too long (maximum 5000 characters)." });
      }
      const report = checkMessage(pasted, language);
      const proofSignal = report.signals.find((signal) => signal.severity === "proof");
      const verdict =
        report.verdict === "dangerous" ? "dangerous" : report.verdict === "suspicious" ? "suspicious" : "safe";
      const signals: Signal[] = report.signals.map((signal) => ({
        code: signal.code,
        severity: signal.severity,
      }));

      const supabase = getSupabaseAdmin();
      let scanId = "";
      try {
        const { data } = await supabase
          .from("scan_history")
          .insert({
            user_id: user?.id ?? null,
            source: scanSource,
            content_type: "message",
            content_preview: sanitizePreview("message", pasted),
            verdict,
            threat_type: verdict === "dangerous" ? "phishing" : "none",
            risk_level: verdict === "dangerous" ? "high" : verdict === "suspicious" ? "medium" : "low",
            explanation: signals.map((signal) => signal.code).join("; ") || "NO_SIGNALS",
            language_detected: "en",
            risk_score: proofSignal ? 100 : report.riskScore ?? 0,
            confidence_score: 0,
            processing_status: "completed",
            processed_at: new Date().toISOString(),
            processing_error: null,
          })
          .select("id")
          .single();
        scanId = data?.id ?? "";
      } catch (dbErr: any) {
        console.error("[Sussbury Scan Record Failed]:", dbErr?.message || dbErr);
      }

      return res.json({
        success: true,
        scan: {
          id: scanId,
          contentType: "message",
          verdict,
          threatType: verdict === "dangerous" ? "phishing" : "none",
          riskLevel: verdict === "dangerous" ? "high" : verdict === "suspicious" ? "medium" : "low",
          riskScore: proofSignal ? 100 : report.riskScore ?? null,
          explanation: signals.map((signal) => signal.code).join("; ") || "NO_SIGNALS",
          processingStatus: "completed",
          processedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
        evidence: { signals, sourcesChecked: ["message"], sourcesFailed: [], link: report.link, phone: report.phone },
      });
    }

    if (contentType !== "url") {
      return res.status(400).json({ success: false, message: "Content type must be 'url', 'wallet' or 'message'." });
    }
    if (!content || typeof content !== "string" || !content.trim()) {
      return res.status(400).json({ success: false, message: "Content must be a non-empty string." });
    }

    const trimmedUrl = content.trim();
    if (trimmedUrl.length > 2000) {
      return res.status(400).json({ success: false, message: "URL is too long (maximum 2000 characters)." });
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(trimmedUrl);
    } catch {
      // The app has always accepted a bare host and prepended https:// to it. The
      // API refused it, which meant the two disagreed about the same input. The
      // rule is now in one place: what the client accepts, the API accepts.
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmedUrl)) {
        return res.status(400).json({ success: false, message: "Invalid URL format." });
      }
      if (/^(mailto|tel|javascript|data|file|ftp|ws|wss|about|chrome):/i.test(trimmedUrl)) {
        return res.status(400).json({ success: false, message: "Protocol must be http: or https:." });
      }
      try {
        parsedUrl = new URL(`https://${trimmedUrl}`);
      } catch {
        return res.status(400).json({ success: false, message: "Invalid URL format." });
      }
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      return res.status(400).json({ success: false, message: "Protocol must be http: or https:." });
    }
    // Everything after this point works on the same normalized URL the client
    // would have sent, so a bare host is scanned as the address it names.
    const scanUrl = parsedUrl.toString();
    const hostname = parsedUrl.hostname.toLowerCase();
    // The literal-string check stays as a fast refusal, but the real guard is
    // the resolved address: it also catches 127.0.0.2, decimal IPs, IPv6-mapped
    // forms and any name that points inside the network. The page fetch repeats
    // the check on every redirect hop (see inspectPage).
    if (hostname === "localhost" || hostname.endsWith(".localhost")) {
      return res.status(400).json({ success: false, message: "Localhost scanning is not permitted." });
    }
    try {
      await assertPublicHost(hostname);
    } catch (error: any) {
      const message = String(error?.message || "");
      // The resolver's failure does not always arrive with a code we can read.
      // Measured on the deployed runtime: a plain Error with no code at all, which
      // is why the dead-domain sentence existed in the code and never appeared.
      // So the question "does this name exist at all" is asked again, of a second
      // resolver, instead of being guessed from the shape of the error.
      // A literal address is never a name that failed to resolve: it is an
      // address we refuse to point the scanner at.
      const isLiteralAddress = /^[0-9.]+$/.test(hostname) || hostname.includes(":");
      const dnsAnswer = isLiteralAddress ? "resolves" : await lookupDns(hostname);
      console.error("[Sussbury Host Guard] refused", hostname, "|", message, "| dns:", dnsAnswer);
      if (message.includes("HOST_NOT_RESOLVING") || dnsAnswer === "no-record") {
        return res.status(400).json({
          success: false,
          code: "DNS_NO_RECORD",
          message: "That domain does not resolve to any address. A site that has been taken down cannot be checked, and a scam domain disappearing is itself a sign the scam was real.",
        });
      }
      if (dnsAnswer === "unknown") {
        return res.status(503).json({
          success: false,
          message: "We could not resolve that address just now, so it was not checked. Try again in a moment.",
        });
      }
      return res.status(400).json({ success: false, message: "That address is not a public one, so it cannot be scanned." });
    }
    if (parsedUrl.username || parsedUrl.password) {
      return res.status(400).json({ success: false, message: "URLs with embedded authentication are not permitted." });
    }

    const validLanguages = ["en", "ar", "fr", "es", "de", "nl"];
    const validatedLanguage = validLanguages.includes(language) ? language : "en";

    const supabase = getSupabaseAdmin();
    let scanId = "";

    try {
      const { data: scanData, error: scanInsertError } = await supabase
        .from("scan_history")
        .insert({
          user_id: user?.id ?? null,
          source: scanSource,
          content_type: "url",
          content_preview: sanitizePreview("url", scanUrl),
          verdict: "suspicious",
          threat_type: "none",
          risk_level: "medium",
          explanation: "Scan started.",
          language_detected: validatedLanguage,
          risk_score: 0,
          confidence_score: 0,
          processing_status: "queued",
          processed_at: null,
          processing_error: null,
        })
        .select("id")
        .single();

      if (scanInsertError || !scanData) {
        // The history row is bookkeeping. Losing it must not cost the caller
        // the verdict they asked for, so the scan runs and the failure is
        // logged loudly instead of being swallowed.
        console.error("[Sussbury Scan Record Failed]: insert rejected:", scanInsertError?.message || "no row returned");
        scanId = "";
      } else {
        scanId = scanData.id;
      }
    } catch (dbErr: any) {
      console.error("[Sussbury Scan Record Failed]:", dbErr?.message || dbErr);
      scanId = "";
    }

    if (scanId) {
      await supabase.from("scan_history").update({ processing_status: "processing" }).eq("id", scanId);
    }

    // Signals: each one is measured, or reported as unavailable. None is guessed.
    const [domainAge, threatTable, dns] = await Promise.all([
      lookupDomainAge(hostname),
      lookupThreatTable(scanUrl, hostname),
      lookupDns(hostname),
    ]);
    let report: SignalReport;
    try {
      report = await analyzeUrlSignals(scanUrl, {
        domainAgeDays:
          domainAge.status === "known" && typeof domainAge.ageDays === "number" ? domainAge.ageDays : null,
        threatTable,
        dns,
        // A link that leaves the host is judged where it lands, too.
        destination: async (destinationHost: string) => {
          const [age, table] = await Promise.all([
            lookupDomainAge(destinationHost),
            lookupThreatTable(`https://${destinationHost}/`, destinationHost),
          ]);
          return {
            domainAgeDays: age.status === "known" && typeof age.ageDays === "number" ? age.ageDays : null,
            threatTable: table,
          };
        },
      });
    } catch (error: any) {
      console.error("[Sussbury Signal Error]:", error?.message || error);
      await markScanAsFailed(scanId, error?.message || "SIGNAL_ERROR");
      return res.status(503).json({ success: false, scanId, message: "The checks could not run. Try again in a moment." });
    }

    const threatType = report.signals.some(
      (signal) =>
        signal.code === "LISTED_BLOCKLIST" ||
        signal.code === "BRAND_IMPERSONATION" ||
        signal.code === "PAGE_PASSWORD_FIELD" ||
        signal.code === "PAGE_CARD_FIELD"
    )
      ? "phishing"
      : "none";
    // "unknown" means the page was never checked, so it must not be filed as
    // low risk next to sites that were checked and came back clean.
    const riskLevel =
      report.verdict === "dangerous"
        ? "high"
        : report.verdict === "suspicious" || report.verdict === "unknown"
          ? "medium"
          : "low";

    // Compact fallback for anything that is not the app UI (history CSV, API
    // consumers). The app renders its own localized sentence per code.
    const englishSummary =
      report.signals
        .filter((signal) => signal.severity !== "info")
        .map((signal) => signal.code + (signal.params ? " " + JSON.stringify(signal.params) : ""))
        .join("; ") || "NO_SIGNALS";

    const processedAt = new Date().toISOString();
    if (scanId) try {
      const { error: updateError } = await supabase
        .from("scan_history")
        .update({
          verdict: report.verdict,
          threat_type: threatType,
          risk_level: riskLevel,
          risk_score: report.riskScore,
          confidence_score: null,
          explanation: englishSummary,
          processing_status: "completed",
          processed_at: processedAt,
          processing_error: report.sourcesFailed.length ? "Feeds unavailable: " + report.sourcesFailed.join(", ") : null,
        })
        .eq("id", scanId);
      if (updateError) throw new Error(updateError.message);
    } catch (error: any) {
      console.error("[Sussbury Scan Record Failed]: final update rejected:", error?.message || error);
    }

    if (scanId) try {
      const evidenceRows = report.signals.map((signal) => ({
        scan_id: scanId,
        evidence_type: "signal",
        title: signal.code,
        value: signal.params ? JSON.stringify(signal.params) : null,
        source: "deterministic",
        verification_status: "measured",
        confidence: signal.severity === "high" ? 100 : signal.severity === "medium" ? 60 : 20,
        forensic_layer: "rules",
      }));
      if (evidenceRows.length > 0) await supabase.from("scan_evidence").insert(evidenceRows);
    } catch (evidenceError) {
      console.warn("[Sussbury Evidence Insert Warning]:", evidenceError);
    }

    if (scanId) try {
      await supabase.rpc("process_scan", { p_scan_id: scanId });
    } catch (rpcError) {
      console.warn("[Sussbury RPC process_scan warning]:", rpcError);
    }

    let incidentId: string | null = null;
    let notificationId: string | null = null;
    if (scanId) try {
      const { data: incident } = await supabase
        .from("incident_cases")
        .select("id")
        .eq("related_scan", scanId)
        .maybeSingle();
      if (incident) {
        incidentId = incident.id;
        const { data: notification } = await supabase
          .from("notifications")
          .select("id")
          .eq("incident_id", incident.id)
          .maybeSingle();
        if (notification) notificationId = notification.id;
      }
    } catch (incidentError) {
      console.warn("[Sussbury Incident Query Warning]:", incidentError);
    }

    return res.json({
      success: true,
      scan: {
        id: scanId,
        contentType: "url",
        verdict: report.verdict,
        threatType,
        riskLevel,
        riskScore: report.riskScore,
        explanation: englishSummary,
        processingStatus: "completed",
        processedAt,
        createdAt: processedAt,
      },
      evidence: {
        signals: report.signals,
        sourcesChecked: report.sourcesChecked,
        sourcesFailed: report.sourcesFailed,
        domainAge,
        redirects: report.redirects ?? [],
      },
      incidentId,
      notificationId,
    });
  });


  // Daily ingest of Sussbury's own threat table. Called by Vercel Cron, which
  // sends the CRON_SECRET as an Authorization bearer when the variable is set
  // on the project; the same secret runs the job by hand. Every attempt writes
  // a row to threat_feed_runs, including the failures, so a silent stale table
  // is not possible.
  // One source per path, so the cron can pull them separately: a single call
  // that pulls every feed at once left no margin inside the function's budget.
  const ingestHandler = async (req: any, res: any) => {
    // The shared secret is the only way in. A header is something any caller
    // can type, so a platform-looking header is not authentication: Vercel's
    // own cron sends `Authorization: Bearer $CRON_SECRET`, which is this check.
    const secret = (process.env.CRON_SECRET ?? process.env.INGEST_SECRET)?.trim();
    const presented = String(req.headers.authorization ?? "");
    const authorized = Boolean(secret) && presented === `Bearer ${secret}`;
    if (!authorized) {
      return res.status(401).json({ success: false, message: "Not authorized." });
    }

    // The monthly brand verification cannot run inside a sixty-second function, so
    // it is handed to the long-running service on the first of the month.
    if (new Date().getUTCDate() === 1 && process.env.VERIFY_SERVICE_URL) {
      fetch(`${process.env.VERIFY_SERVICE_URL.replace(/\/$/, "")}/api/v1/internal/verify-brands`, {
        method: "POST",
        headers: { Authorization: `Bearer ${(process.env.CRON_SECRET ?? process.env.INGEST_SECRET ?? "").trim()}` },
      }).catch((error: any) => console.error("[Sussbury Brand Verify] could not reach the service:", error?.message));
    }

    const supabase = getSupabaseAdmin();
    // The rate-limit windows are only useful for the window they count. This run
    // happens once a day, which is often enough to keep the table at a few rows.
    try {
      await supabase
        .from("rate_limit_windows")
        .delete()
        .lt("window_start", new Date(Date.now() - 60 * 60 * 1000).toISOString());
    } catch (cleanupError: any) {
      console.error("[Sussbury Rate Window Cleanup]:", cleanupError?.message || cleanupError);
    }
    const { data: sources, error: sourcesError } = await supabase
      .from("threat_sources")
      .select("name,url,kind")
      .eq("enabled", true);
    if (sourcesError) {
      return res.status(500).json({ success: false, message: "Could not read threat sources.", error: sourcesError.message });
    }

    // Each source is pulled on its own, so one slow feed cannot eat another's
    // budget: the cron calls this endpoint once per source (see vercel.json),
    // and a call with no ?source= still pulls everything for a manual run.
    const pullSource = async (source: { name: string; url: string; kind: string }, budgetMs = 45000) => {
      const startedAt = new Date().toISOString();
      const { data: run } = await supabase
        .from("threat_feed_runs")
        .insert({ source: source.name, started_at: startedAt })
        .select("id")
        .single();

      const raiseAlert = async (message: string) => {
        // A source we switched off on purpose is not a failure. An alert about
        // one would be a false alarm, and false alarms teach people to ignore
        // the banner.
        if ((source as any).enabled === false) return;
        try {
          await supabase.from("feed_alerts").insert({ source: source.name, message });
        } catch (alertError: any) {
          console.error("[Sussbury Feed Alert Failed]:", alertError?.message || alertError);
        }
      };

      try {
        const response = await fetch(source.url, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; sussbury-ingest/1.0; +https://sussbury.vercel.app)" },
          signal: AbortSignal.timeout(Math.max(5000, Math.min(45000, budgetMs))),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.text();
        const entries = parseFeed(source.kind as any, body);
        if (entries.length === 0) throw new Error("Feed returned no usable entries");

        // Batched, because one statement over two hundred thousand rows hits
        // the database's own statement timeout, and a round trip per thousand
        // rows put the whole job past the function's budget. 25000 per call is
        // the middle that fits both.
        let written = 0;
        const batchDeadline = Date.now() + budgetMs;
        for (let i = 0; i < entries.length; i += 25000) {
          // Writing is the slow half. A feed that parses in a second can still
          // need minutes to land, and a run cut off here must say so rather than
          // leave a half-written source that looks fresh.
          if (batchDeadline - Date.now() < 5000) {
            throw new Error(`time budget exhausted after ${written} of ${entries.length} entries`);
          }
          const batch = entries.slice(i, i + 25000);
          const { data: batchWritten, error } = await supabase.rpc("ingest_threat_entries", {
            p_source: source.name,
            p_kind: source.kind,
            p_entries: batch,
          });
          if (error) throw new Error(error.message);
          written += typeof batchWritten === "number" ? batchWritten : batch.length;
        }

        await supabase
          .from("threat_feed_runs")
          .update({ finished_at: new Date().toISOString(), ok: true, fetched: entries.length, written })
          .eq("id", run?.id);
        return { source: source.name, ok: true, fetched: entries.length, written };
      } catch (error: any) {
        const message = String(error?.message || error).slice(0, 500);
        await supabase
          .from("threat_feed_runs")
          .update({ finished_at: new Date().toISOString(), ok: false, error: message })
          .eq("id", run?.id);
        await raiseAlert(message);
        return { source: source.name, ok: false, error: message };
      }
    };

    const recordSkippedSource = async (name: string, message: string) => {
      const at = new Date().toISOString();
      try {
        await supabase.from("threat_feed_runs").insert({
          source: name,
          started_at: at,
          finished_at: at,
          ok: false,
          error: message,
        });
        await supabase.from("feed_alerts").insert({ source: name, message });
      } catch (skipError: any) {
        console.error("[Sussbury Ingest Skip Record]:", skipError?.message || skipError);
      }
    };

    const only = String(req.params?.source ?? req.query.source ?? "").trim();
    // A source with no feed behind it (a list seeded by hand) has nothing to
    // fetch. Pulling it would write a failed run and raise an alert every day
    // for a source that is working exactly as intended.
    const fetchable = (sources ?? []).filter((source: any) => /^https?:\/\//i.test(String(source.url ?? "")));
    const selected = only ? fetchable.filter((source) => source.name === only) : fetchable;
    if (only && selected.length === 0) {
      return res.status(404).json({ success: false, message: "No enabled source with that name." });
    }

    // The function is killed at sixty seconds, so the run keeps its own clock.
    // A source that will not fit is recorded as skipped with an alert instead of
    // being cut off in silence: a table fed by the one small feed that did fit
    // looks fresh while the rest of it rots.
    const budgetMs = Number(process.env.INGEST_BUDGET_MS ?? 45000);
    const deadline = Date.now() + budgetMs;
    const results: any[] = [];
    for (const source of selected) {
      const remaining = deadline - Date.now();
      if (remaining < 8000) {
        const message = "skipped: not enough time left in this function";
        await recordSkippedSource(source.name, message);
        results.push({ source: source.name, ok: false, skipped: true, error: message });
        continue;
      }
      results.push(await pullSource(source, remaining));
    }

    return res.json({ success: true, sources: selected.length, results });
  };

  app.all("/api/v1/internal/ingest", ingestHandler);
  app.all("/api/v1/internal/ingest/:source", ingestHandler);

  // Domain registration age (RDAP). Returns status "unknown" rather than a
  // guess when the registry cannot be reached.
  const domainAgeLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 30, keyPrefix: "domain-age" });

  app.get("/api/v1/domain-age", domainAgeLimiter, async (req, res) => {
    const domain = normalizeDomain(String(req.query.domain ?? ""));
    if (!domain) {
      return res.status(400).json({ error: "Bad Request", message: "Provide a valid 'domain' query parameter." });
    }
    const result = await lookupDomainAge(domain);
    return res.json({ success: true, ...result });
  });


  /**
   * Deleting an account means deleting it.
   *
   * The rows go first, from the leaves upward, and the auth user goes last. That
   * order is the one that cannot half-fail in a way that hurts: if the auth delete
   * fails, the person's data is already gone and what is left is an empty account
   * they can try again on; if any row delete fails, we stop before touching auth,
   * so the person keeps a working login and nothing is orphaned behind it.
   *
   * Nothing here is a soft delete, an anonymised copy or an analytics record.
   */
  app.post("/api/v1/account/delete", async (req, res) => {
    const user = await authenticateUser(req, res);
    if (!user) return;

    const supabase = getSupabaseAdmin();
    const userId = user.id;

    const fail = async (step: string, message?: string) => {
      console.error(`[Sussbury Account Delete] ${step} failed:`, message || "unknown");
      return res.status(500).json({
        success: false,
        message: "Nothing more was deleted. Try again, or write to us and we will finish it by hand.",
      });
    };

    try {
      const { data: scans } = await supabase.from("scan_history").select("id").eq("user_id", userId);
      const scanIds = (scans ?? []).map((row: any) => row.id);
      if (scanIds.length > 0) {
        const { error } = await supabase.from("scan_evidence").delete().in("scan_id", scanIds);
        if (error) return fail("scan_evidence", error.message);
      }

      for (const [table, column] of [
        ["incident_cases", "user_id"],
        ["notifications", "user_id"],
        ["family_alerts", "senior_id"],
        ["family_alerts", "guardian_id"],
        ["trusted_contacts", "owner_id"],
        ["blocked_senders", "senior_id"],
        ["blocked_senders", "guardian_id"],
        ["app_settings", "user_id"],
        ["money_reports", "user_id"],
        ["scan_history", "user_id"],
      ] as const) {
        const { error } = await supabase.from(table).delete().eq(column, userId);
        // A table this user has nothing in is not a failure.
        if (error && !/does not exist|schema cache/i.test(error.message)) {
          return fail(table, error.message);
        }
      }

      // Anyone this person was the guardian of loses the link, not their account.
      const { error: unlinkError } = await supabase
        .from("profiles")
        .update({ guardian_id: null })
        .eq("guardian_id", userId);
      if (unlinkError) return fail("unlink guardians", unlinkError.message);

      const { error: profileError } = await supabase.from("profiles").delete().eq("id", userId);
      if (profileError) return fail("profiles", profileError.message);

      const { error: authError } = await supabase.auth.admin.deleteUser(userId);
      if (authError) return fail("auth user", authError.message);

      return res.json({ success: true });
    } catch (error: any) {
      return fail("unexpected", error?.message);
    }
  });


  /**
   * Monthly re-verification of brand domain ownership. A domain can change hands,
   * and a stale ownership record is worse than none: it would let a domain we once
   * proved keep passing as the brand's own after someone else bought it.
   */
  app.all("/api/v1/internal/verify-brands", async (req, res) => {
    const secret = (process.env.CRON_SECRET ?? process.env.INGEST_SECRET)?.trim();
    const presented = String(req.headers.authorization ?? "");
    if (!secret || presented !== `Bearer ${secret}`) {
      return res.status(401).json({ success: false, message: "Not authorized." });
    }
    try {
      const rows = await verifyBrandDomains();
      const proven = rows.filter((row) => row.proof !== "unproven");
      const lost = regressions(rows);
      if (lost.length > 0) {
        await getSupabaseAdmin().from("feed_alerts").insert({
          source: "brand-domains",
          message: `Ownership could not be proven for ${lost.length} domain(s) that were proven last month: ${lost.slice(0, 20).join(", ")}`,
          acknowledged: false,
        });
      }
      return res.json({
        success: true,
        proven: proven.length,
        unproven: rows.length - proven.length,
        regressions: lost,
        certificateProven: proven.filter((row) => row.proof.startsWith("certificate")).map((row) => `${row.domain}=${row.proof.slice(12)}`),
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error?.message || "verification failed" });
    }
  });

  return app;
}
