import fs from 'node:fs';
import { lookup } from 'node:dns/promises';
import { connect as tlsConnect } from 'node:tls';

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

const certOrg = (host) => new Promise((resolve) => {
  let done = false;
  const finish = (v) => { if (!done) { done = true; resolve(v); } };
  try {
    const s = tlsConnect({ host, servername: host, port: 443, timeout: 8000, rejectUnauthorized: false }, () => {
      const c = s.getPeerCertificate();
      finish(c?.subject?.O || null);
      s.end();
    });
    s.on('timeout', () => { finish(null); s.destroy(); });
    s.on('error', () => finish(null));
  } catch { finish(null); }
});

const src = fs.readFileSync(new URL('../signals.ts', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('const BRAND_HOSTS'), src.indexOf('True when the host belongs'));
const entries = [...block.matchAll(/^  ([a-z]+): \[([\s\S]*?)\],/gm)].map(m => ({ brand: m[1], domains: [...m[2].matchAll(/"([a-z0-9.-]+)"/g)].map(x => x[1]) }));

const ips = async (d) => { try { return (await lookup(d, { all: true })).map(a => a.address); } catch { return []; } };
const nsList = async (d) => { try { const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${d}&type=NS`, { headers: { Accept: 'application/dns-json' } }); const j = await r.json(); return (j.Answer || []).filter(a => a.type === 2).map(a => String(a.data).toLowerCase().replace(/\.$/, '')); } catch { return []; } };
const net = (ip) => ip.split('.').slice(0, 3).join('.');

const results = [];
for (const { brand, domains } of entries) {
  const primary = domains.find(d => d === `${brand}.com`) || domains[0];
  const primaryIps = await ips(primary);
  const primaryNs = await nsList(primary);
  const primaryNets = new Set(primaryIps.map(net));
  const legal = LEGAL[brand] || [];
  for (const domain of domains) {
    if (domain === primary) { results.push({ brand, domain, proof: 'primary' }); continue; }
    let proof = null;
    try {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
      const r = await fetch(`https://${domain}/`, { redirect: 'follow', signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0 sussbury-verify' } });
      clearTimeout(t);
      const fh = new URL(r.url).hostname.replace(/^www\./, '');
      if (fh === primary || fh.endsWith('.' + primary)) proof = 'redirect:' + fh;
    } catch {}
    if (!proof) { const a = await ips(domain); if (a.some(i => primaryNets.has(net(i)))) proof = 'address-space'; }
    if (!proof) { const n = await nsList(domain); if (n.some(x => primaryNs.includes(x))) proof = 'nameservers'; }
    if (!proof) {
      const org = await certOrg(domain);
      // Only an organisation that is actually present and matches the brand's
      // legal name counts. A domain-validated certificate carries none.
      if (org && legal.some(l => org.toLowerCase().includes(l.toLowerCase().split(',')[0]))) proof = 'certificate:' + org;
    }
    results.push({ brand, domain, proof: proof || 'unproven' });
  }
}
const proven = results.filter(r => r.proof !== 'unproven');
console.log(JSON.stringify({ proven: proven.length, unproven: results.length - proven.length, undetermined: 0 }));
console.log('CERT-PROVEN:', proven.filter(r => r.proof.startsWith('certificate')).map(r => `${r.domain} = ${r.proof.slice(12)}`).join(' | '));
console.log('STILL UNPROVEN:', results.filter(r => r.proof === 'unproven').map(r => r.domain).join(' '));
fs.writeFileSync(new URL('../.brand-domain-verification.json', import.meta.url), JSON.stringify(results, null, 1));
