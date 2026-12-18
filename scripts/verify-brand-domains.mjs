// Prove, per domain, that the brand owns it: redirect to the primary domain, an
// address in the primary's space, or the brand's own nameservers.
import fs from 'node:fs';
import { lookup } from 'node:dns/promises';

const src = fs.readFileSync(new URL('../signals.ts', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('const BRAND_HOSTS'), src.indexOf('True when the host belongs'));
const entries = [...block.matchAll(/^  ([a-z]+): \[([\s\S]*?)\],/gm)].map(m => ({
  brand: m[1],
  domains: [...m[2].matchAll(/"([a-z0-9.-]+)"/g)].map(x => x[1]),
}));

const nsOf = async (d) => { try { return (await lookup(d, { all: true })).map(a => a.address); } catch { return []; } };
const dnsNs = async (d) => {
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${d}&type=NS`, { headers: { Accept: 'application/dns-json' } });
    const j = await r.json();
    return (j.Answer || []).filter(a => a.type === 2).map(a => String(a.data).toLowerCase().replace(/\.$/, ''));
  } catch { return []; }
};
const net = (ip) => ip.split('.').slice(0, 3).join('.');

const results = [];
for (const { brand, domains } of entries) {
  const primary = domains.find(d => d === `${brand}.com`) || domains[0];
  const primaryIps = await nsOf(primary);
  const primaryNs = await dnsNs(primary);
  const primaryNets = new Set(primaryIps.map(net));
  for (const domain of domains) {
    if (domain === primary) { results.push({ brand, domain, proof: 'primary' }); continue; }
    let proof = null;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(`https://${domain}/`, { redirect: 'follow', signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 sussbury-verify' } });
      clearTimeout(t);
      const finalHost = new URL(r.url).hostname.replace(/^www\./, '');
      if (finalHost === primary || finalHost.endsWith('.' + primary)) proof = 'redirect:' + finalHost;
    } catch {}
    if (!proof) {
      const ips = await nsOf(domain);
      if (ips.some(ip => primaryNets.has(net(ip)))) proof = 'address-space';
    }
    if (!proof) {
      const ns = await dnsNs(domain);
      if (ns.some(n => primaryNs.includes(n))) proof = 'nameservers';
    }
    results.push({ brand, domain, proof: proof || 'unproven' });
  }
}
const counts = results.reduce((acc, r) => { acc[r.proof.startsWith('unproven') ? 'unproven' : 'proven']++; return acc; }, { proven: 0, unproven: 0 });
console.log(JSON.stringify(counts));
console.log(results.filter(r => r.proof === 'unproven').map(r => `${r.brand}:${r.domain}`).join(' '));
fs.writeFileSync(new URL('../.brand-domain-verification.json', import.meta.url), JSON.stringify(results, null, 1));
console.log('run monthly; write the proven domains into src/lib/verified-brand-domains.ts');
