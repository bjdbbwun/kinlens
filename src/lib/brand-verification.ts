// Brand domain verification, as a module the monthly route can call.
import { lookup } from "node:dns/promises";
import { connect as tlsConnect } from "node:tls";
import { BRAND_HOSTS } from "../../signals.js";
import { VERIFIED_BRAND_DOMAINS } from "./verified-brand-domains.js";

const LEGAL = {
  google: ['Google LLC', 'Google Inc.', 'Google Ireland Limited'],
  amazon: ['Amazon.com, Inc.', 'Amazon Technologies, Inc.', 'Amazon Europe Core S.à r.l.'],
  microsoft: ['Microsoft Corporation'],
  apple: ['Apple Inc.'],
  paypal: ['PayPal, Inc.', 'PayPal Inc.', 'PayPal (Europe) S.à r.l. et Cie, S.C.A.'],
  netflix: ['Netflix, Inc.'],
  facebook: ['Meta Platforms, Inc.', 'Facebook, Inc.'],
  whatsapp: ['WhatsApp LLC', 'WhatsApp Inc.'],
  instagram: ['Instagram, LLC', 'Meta Platforms, Inc.'],
  chase: ['JPMorgan Chase Bank, N.A.', 'JPMorgan Chase & Co.'],
  bankofamerica: ['Bank of America, N.A.', 'Bank of America Corporation'],
  wellsfargo: ['Wells Fargo Bank, N.A.', 'Wells Fargo & Company'],
  dhl: ['Deutsche Post AG', 'DHL International GmbH'],
  fedex: ['FedEx Corporation', 'Federal Express Corporation'],
  ups: ['United Parcel Service, Inc.', 'UPS Professional Services Inc.'],
  coinbase: ['Coinbase, Inc.', 'Coinbase Europe Limited'],
  binance: ['Binance Holdings Limited', 'Binance (Services) Holdings Limited'],
  outlook: ['Microsoft Corporation'],
  icloud: ['Apple Inc.'],
  dropbox: ['Dropbox, Inc.'],
  linkedin: ['LinkedIn Corporation', 'Microsoft Corporation'],
  stripe: ['Stripe, Inc.', 'Stripe Payments UK Limited'],
  revolut: ['Revolut Ltd', 'Revolut Bank UAB'],
};

const certOrg = (host: string): Promise<string | null> => new Promise((resolve) => {
  let done = false;
  const finish = (v: string | null) => { if (!done) { done = true; resolve(v); } };
  try {
    const s = tlsConnect({ host, servername: host, port: 443, timeout: 8000, rejectUnauthorized: false }, () => {
      const c = s.getPeerCertificate();
      const org = c?.subject?.O;
      finish(typeof org === "string" && org.length > 0 ? org : null);
      s.end();
    });
    s.on("timeout", () => { finish(null); s.destroy(); });
    s.on("error", () => finish(null));
  } catch { finish(null); }
});

const ips = async (d) => { try { return (await lookup(d, { all: true })).map((a) => a.address); } catch { return []; } };
const nsList = async (d) => {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${d}&type=NS`, { headers: { Accept: "application/dns-json" } });
    const j = await r.json();
    return (j.Answer || []).filter((a) => a.type === 2).map((a) => String(a.data).toLowerCase().replace(/\.$/, ""));
  } catch { return []; }
};
const net = (ip) => ip.split(".").slice(0, 3).join(".");

export interface VerificationRow { brand: string; domain: string; proof: string }

export async function verifyBrandDomains(): Promise<VerificationRow[]> {
  const results: VerificationRow[] = [];
  for (const [brand, domains] of Object.entries(BRAND_HOSTS) as [string, string[]][]) {
    const primary = domains.find((d) => d === `${brand}.com`) || domains[0];
    const primaryIps = await ips(primary);
    const primaryNs = await nsList(primary);
    const primaryNets = new Set(primaryIps.map(net));
    const legal = LEGAL[brand as keyof typeof LEGAL] || [];
    for (const domain of domains) {
      if (domain === primary) { results.push({ brand, domain, proof: "primary" }); continue; }
      let proof: string | null = null;
      try {
        const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
        const r = await fetch(`https://${domain}/`, { redirect: "follow", signal: c.signal, headers: { "User-Agent": "Mozilla/5.0 sussbury-verify" } });
        clearTimeout(t);
        const fh = new URL(r.url).hostname.replace(/^www\./, "");
        if (fh === primary || fh.endsWith("." + primary)) proof = "redirect:" + fh;
      } catch {}
      if (!proof) { const a = await ips(domain); if (a.some((i) => primaryNets.has(net(i)))) proof = "address-space"; }
      if (!proof) { const n = await nsList(domain); if (n.some((x) => primaryNs.includes(x))) proof = "nameservers"; }
      if (!proof) {
        const org = await certOrg(domain);
        if (org && legal.some((l: string) => org.toLowerCase().includes(l.toLowerCase().split(",")[0]))) proof = "certificate:" + org;
      }
      results.push({ brand, domain, proof: proof || "unproven" });
    }
  }
  return results;
}

/** Domains that were proven last month and cannot be proven now. */
export function regressions(rows: VerificationRow[]): string[] {
  const proven = new Set(Object.values(VERIFIED_BRAND_DOMAINS).flat());
  return rows.filter((r) => proven.has(r.domain) && r.proof === "unproven").map((r) => r.domain);
}
