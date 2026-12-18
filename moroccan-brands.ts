// ---------------------------------------------------------------------------
// Moroccan brands a phishing page would name.
//
// Every entry carries the domains that legitimately belong to the brand, so the
// impersonation check can stay quiet on the real site, and the evidence we have
// for those domains. Confidence is not decoration: a brand we have only seen
// through DNS is treated more carefully than one whose own page we read,
// because getting the domain list wrong would flag the brand's real site.
//
// Source of the list and the evidence lines: moroccan-brands.json, built
// 2026-12-17 from each brand's own site, DNS and published warnings.
// ---------------------------------------------------------------------------

export type BrandConfidence = "own-page" | "domain-answered" | "dns-only";

export interface MoroccanBrand {
  id: string;
  name: string;
  /** Spellings a fake page would put in its title. Matched as whole tokens. */
  aliases: string[];
  /** The brand's own domains. A page here is never an impersonation. */
  officialDomains: string[];
  category: "bank" | "payment" | "telco" | "marketplace" | "delivery" | "retail" | "postal";
  confidence: BrandConfidence;
  /** What we saw, and when. */
  evidence: string;
}

export const MOROCCAN_BRANDS: MoroccanBrand[] = [
  {
    id: "attijariwafa",
    name: "Attijariwafa Bank",
    aliases: ["attijariwafa", "attijariwafabank", "attijariwafa bank", "attijari", "attijarinet", "wafabank", "bank assafa"],
    // The .ma address resolves to the same Cloudflare addresses as the .com
    // (checked 2026-12-18), which is the same host serving the same site.
    officialDomains: ["attijariwafabank.com", "attijariwafa.com", "attijariwafabank.ma"],
    category: "bank",
    confidence: "own-page",
    evidence: "attijariwafabank.com served its own 2026-04 warning about identity usurpation; oauth.attijariwafa.com is its SSO endpoint",
  },
  {
    id: "bcp",
    name: "Banque Centrale Populaire",
    aliases: ["banque centrale populaire", "banque populaire", "groupe bcp", "bcp", "chaabi"],
    // groupebcp.com is the group site the bank serves; groupecp.com is kept
    // because bcp.ma was recorded redirecting to it.
    officialDomains: ["bcp.ma", "groupebcp.com", "groupecp.com"],
    category: "bank",
    confidence: "own-page",
    evidence: "bcp.ma redirects to www.groupecp.com (fetched 2026-12-17)",
  },
  {
    id: "bankofafrica",
    name: "Bank of Africa",
    aliases: ["bank of africa", "bmce", "bmce bank"],
    officialDomains: ["bankofafrica.ma", "bmcebank.ma"],
    category: "bank",
    confidence: "dns-only",
    evidence: "bankofafrica.ma and bmcebank.ma resolve to 197.230.38.195 (2026-12-17); no HTTP answer",
  },
  {
    id: "cih",
    name: "CIH Bank",
    aliases: ["cih bank", "cihbank", "cih"],
    officialDomains: ["cihbank.ma"],
    category: "bank",
    confidence: "dns-only",
    evidence: "cihbank.ma resolves to 105.73.80.156 (2026-12-17); no HTTP answer",
  },
  {
    id: "creditdumaroc",
    name: "Crédit du Maroc",
    aliases: ["credit du maroc", "crédit du maroc"],
    officialDomains: ["creditdumaroc.ma"],
    category: "bank",
    confidence: "own-page",
    evidence: "www.creditdumaroc.ma title 'Particulier | Crédit du Maroc' (2026-12-17)",
  },
  {
    id: "bmci",
    name: "BMCI",
    aliases: ["bmci"],
    officialDomains: ["bmci.ma"],
    category: "bank",
    confidence: "own-page",
    evidence: "www.bmci.ma title 'BMCI | Particuliers' (2026-12-17)",
  },
  {
    id: "creditagricole",
    name: "Crédit Agricole du Maroc",
    aliases: ["credit agricole du maroc", "crédit agricole du maroc", "credit agricole"],
    officialDomains: ["creditagricole.ma"],
    category: "bank",
    confidence: "own-page",
    evidence: "www.creditagricole.ma title 'Crédit Agricole du Maroc' (2026-12-17)",
  },
  {
    id: "albarid",
    name: "Al Barid Bank",
    aliases: ["al barid bank", "al barid", "barid bank"],
    officialDomains: ["albaridbank.ma"],
    category: "bank",
    confidence: "own-page",
    evidence: "www.albaridbank.ma title 'Al Barid Bank' (2026-12-17)",
  },
  {
    id: "baridcash",
    name: "Barid Cash",
    aliases: ["barid cash"],
    officialDomains: ["baridcash.ma"],
    category: "payment",
    confidence: "own-page",
    evidence: "www.baridcash.ma title 'Barid Cash' (2026-12-17)",
  },
  {
    id: "wafacash",
    name: "Wafacash",
    aliases: ["wafacash", "wafa cash"],
    // wafacash.ma serves the same site as wafacash.com (same titles, same
    // pages), and is the address Wafacash publishes for Morocco.
    officialDomains: ["wafacash.com", "wafacash.ma"],
    category: "payment",
    confidence: "domain-answered",
    evidence: "wafacash.com answers behind Cloudflare (HTTP 403 challenge, 2026-12-17)",
  },
  {
    id: "cashplus",
    name: "Cash Plus",
    aliases: ["cash plus", "cashplus"],
    officialDomains: ["cashplus.ma"],
    category: "payment",
    confidence: "own-page",
    evidence: "www.cashplus.ma title 'Cash Plus, La fintech qui facilite votre quotidien' (2026-12-17)",
  },
  {
    id: "sgmaroc",
    name: "Société Générale Maroc",
    aliases: ["societe generale", "société générale", "societe generale maroc", "soge"],
    officialDomains: ["sgmaroc.com"],
    category: "bank",
    confidence: "domain-answered",
    evidence: "sgmaroc.com zone is served by Société Générale's own nameservers (sgns01.socgen.com, DNS 2026-12-17)",
  },
  {
    id: "inwi",
    name: "inwi",
    aliases: ["inwi"],
    officialDomains: ["inwi.ma"],
    category: "telco",
    confidence: "own-page",
    evidence: "inwi.ma title 'Inwi Maroc : Opérateur Mobile, Fibre & 5G' (2026-12-17)",
  },
  {
    id: "iam",
    name: "Maroc Telecom",
    aliases: ["maroc telecom", "itissalat al maghrib", "itissalat"],
    officialDomains: ["iam.ma"],
    category: "telco",
    confidence: "domain-answered",
    evidence: "iam.ma answers behind Cloudflare (HTTP 403 challenge, 2026-12-17)",
  },
  {
    id: "orange",
    name: "Orange Maroc",
    aliases: ["orange maroc"],
    officialDomains: ["orange.ma"],
    category: "telco",
    confidence: "own-page",
    evidence: "www.orange.ma title 'Orange Maroc - Orange' (2026-12-17)",
  },
  {
    id: "avito",
    name: "Avito",
    aliases: ["avito"],
    officialDomains: ["avito.ma"],
    category: "marketplace",
    confidence: "domain-answered",
    evidence: "avito.ma answers behind Cloudflare (HTTP 403 challenge, 2026-12-17)",
  },
  {
    id: "jumia",
    name: "Jumia",
    aliases: ["jumia"],
    officialDomains: ["jumia.ma"],
    category: "marketplace",
    confidence: "domain-answered",
    evidence: "jumia.ma answers behind Cloudflare (HTTP 403 challenge, 2026-12-17)",
  },
  {
    id: "glovo",
    name: "Glovo",
    aliases: ["glovo"],
    officialDomains: ["glovoapp.com"],
    category: "delivery",
    confidence: "own-page",
    evidence: "glovoapp.com title 'Glovo: whatever you order, in minutes!' (2026-12-17)",
  },
  {
    id: "marjane",
    name: "Marjane",
    aliases: ["marjane", "marjane market"],
    officialDomains: ["marjane.ma"],
    category: "retail",
    confidence: "domain-answered",
    evidence: "marjane.ma answers behind Cloudflare (HTTP 403 challenge, 2026-12-17)",
  },
  {
    id: "cmi",
    name: "Centre Monétique Interbancaire",
    aliases: ["centre monetique interbancaire", "cmi"],
    officialDomains: ["cmi.co.ma"],
    category: "payment",
    confidence: "own-page",
    evidence: "www.cmi.co.ma title 'CMI - Le centre monétique interbancaire' (2026-12-17)",
  },
  {
    id: "poste",
    name: "Poste Maroc",
    aliases: ["poste maroc", "barid al maghrib"],
    officialDomains: ["poste.ma", "barid.ma"],
    category: "postal",
    confidence: "dns-only",
    evidence: "poste.ma and barid.ma resolve (2026-12-17); no HTTP answer",
  },
  {
    id: "youcanpay",
    name: "YouCan Pay",
    aliases: ["youcan pay", "youcanpay", "youcan"],
    officialDomains: ["youcanpay.com"],
    category: "payment",
    confidence: "own-page",
    evidence: "youcanpay.com title 'YouCan Pay | Home page' (2026-12-17)",
  },
];

/** True when the host is one of the brand's own domains, or a subdomain of one. */
export function isOfficialDomain(host: string, domains: string[]): boolean {
  const hostname = host.toLowerCase().replace(/\.$/, "");
  return domains.some((domain) => hostname === domain || hostname.endsWith("." + domain));
}

/**
 * The Moroccan brand named in a page title, on a domain that is not that
 * brand's. Aliases are matched as whole tokens in order, so "banque populaire"
 * matches the phrase and "orange" alone never matches Orange Maroc.
 */
export function moroccanBrandInTitle(title: string, host: string): MoroccanBrand | null {
  if (!title) return null;
  const tokens = title.split(/[^a-z0-9à-ÿ]+/i).filter(Boolean).map((token) => token.toLowerCase());

  for (const brand of MOROCCAN_BRANDS) {
    if (isOfficialDomain(host, brand.officialDomains)) continue;
    for (const alias of brand.aliases) {
      const aliasTokens = alias.split(/[^a-z0-9à-ÿ]+/i).filter(Boolean).map((token) => token.toLowerCase());
      if (aliasTokens.length === 0) continue;
      for (let i = 0; i + aliasTokens.length <= tokens.length; i++) {
        if (aliasTokens.every((token, offset) => tokens[i + offset] === token)) return brand;
      }
    }
  }
  return null;
}

/**
 * The Moroccan brand carried by the domain name itself, on a domain that is
 * not the brand's. A blank lookalike page has no title to read, but
 * attijariwafabank.cn still says what it is copying.
 */
export function moroccanBrandInHost(host: string): MoroccanBrand | null {
  const hostname = host.toLowerCase().replace(/\.$/, "");
  const tokens = hostname.split(/[^a-z0-9à-ÿ]+/i).filter(Boolean).map((token) => token.toLowerCase());

  for (const brand of MOROCCAN_BRANDS) {
    if (isOfficialDomain(hostname, brand.officialDomains)) continue;
    for (const alias of brand.aliases) {
      const aliasTokens = alias.split(/[^a-z0-9à-ÿ]+/i).filter(Boolean).map((token) => token.toLowerCase());
      // A one-word alias inside a domain label is the shape that matters;
      // "banque-populaire" in a host is matched the same way.
      for (let i = 0; i + aliasTokens.length <= tokens.length; i++) {
        if (aliasTokens.every((token, offset) => tokens[i + offset] === token)) return brand;
      }
    }
  }
  return null;
}
