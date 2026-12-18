import test from 'node:test';
import assert from 'node:assert/strict';

import { detectWalletAddresses, firstWalletAddress } from '../src/lib/wallet.ts';
import { brandInTitle, detectRemoteAccessSupport, detectWalletDemand, resolveOnceForTest, typosquatBrand } from '../signals.ts';
import { isGovernmentBrand } from '../src/lib/government-brands.ts';
import { matchScam } from '../src/lib/scam-taxonomy.ts';

test('the five address shapes are recognised', () => {
  const cases: [string, string][] = [
    ['0x742d35Cc6634C0532925a3b844Bc454e4438f44e', 'ethereum'],
    ['bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', 'bitcoin'],
    ['1BoatSLRHtKNngkdXEeobR76b53LETtpyT', 'bitcoin'],
    ['TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE', 'tron'],
    ['rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh', 'xrp'],
  ];
  for (const [address, chain] of cases) {
    const hits = detectWalletAddresses(`send to ${address} today`);
    assert.ok(hits.length >= 1, address);
    assert.equal(hits[0].chain, chain, address);
  }
});

test('a bare address is found without the sentence around it', () => {
  const hit = firstWalletAddress('0x742d35Cc6634C0532925a3b844Bc454e4438f44e');
  assert.ok(hit);
  assert.equal(hit.chain, 'ethereum');
});

test('an address alone is not a demand', () => {
  assert.equal(detectWalletDemand('Deposit address: 0x742d35Cc6634C0532925a3b844Bc454e4438f44e'), null);
  assert.equal(detectWalletDemand('Our exchange lists BTC, ETH and USDT pairs.'), null);
});

test('the behaviour that makes it a scam is caught', () => {
  assert.equal(detectWalletDemand('Connect your wallet to claim your allocation.'), 'connect wallet');
  assert.equal(detectWalletDemand('Send 0.5 ETH to the address below to activate your account.'), 'deposit request');
  assert.equal(detectWalletDemand('Guaranteed returns of 12% monthly, no risk.'), 'promised return');
  assert.equal(detectWalletDemand('Only 3 spots left in this round.'), 'countdown');
});

test('tech support needs the number and the tool together', () => {
  assert.equal(detectRemoteAccessSupport('Call support on +1 888 555 0100 and install AnyDesk so we can help.'), 'anydesk');
  assert.equal(detectRemoteAccessSupport('AnyDesk is a remote desktop application for teams.'), null);
  assert.equal(detectRemoteAccessSupport('Call our shop on +1 888 555 0100 for opening hours.'), null);
});

test('government bodies are recognised as government', () => {
  assert.equal(isGovernmentBrand('irs'), true);
  assert.equal(isGovernmentBrand('paypal'), false);
});

test('a copied bank is phishing and a copied tax office is government impersonation', () => {
  const bank = matchScam([{ code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'paypal' } }]);
  const gov = matchScam([{ code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'irs' } }]);
  assert.equal(bank?.slug, 'phishing');
  assert.equal(gov?.slug, 'government-impersonation');
});

test('the new findings claim their categories', () => {
  assert.equal(matchScam([{ code: 'CONTENT_WALLET_DEPOSIT', severity: 'high', params: { chain: 'ethereum' } }])?.slug, 'investment');
  assert.equal(matchScam([{ code: 'CONTENT_TECH_SUPPORT', severity: 'high', params: { tool: 'anydesk' } }])?.slug, 'tech-support');
  assert.equal(matchScam([{ code: 'MSG_ADVANCED_FEE', severity: 'high' }])?.slug, 'advanced-fee');
});

test('a news site naming a government body is not impersonating it', () => {
  assert.equal(brandInTitle('IRS announces new filing deadline', 'www.nytimes.com'), null);
  assert.equal(brandInTitle('IRS refunds delayed', 'www.irs.gov'), null);
  assert.equal(brandInTitle('IRS refund portal', 'irs-refunds.example.com'), 'irs');
  assert.equal(typosquatBrand('irs-refund-portal.example.com'), 'irs');
  assert.equal(typosquatBrand('www.bbc.co.uk'), null);
});

test('a blocklist hit with no brand named is still phishing', () => {
  const category = matchScam([{ code: 'LISTED_BLOCKLIST', severity: 'high' }]);
  assert.ok(category);
  assert.equal(category.slug, 'phishing');
});

test('a host that changes its answer between lookups cannot reach a private address', async () => {
  // The rebinding shape: the first answer is public, the second is loopback. The
  // guard resolves once and the connection is pinned to what it validated, so the
  // second answer is never asked for.
  const answers = [
    { address: '93.184.216.34', family: 4 },
    { address: '127.0.0.1', family: 4 },
  ];
  let asked = 0;
  const pinned = await resolveOnceForTest('rebind.example', async () => {
    const answer = answers[Math.min(asked, answers.length - 1)];
    asked += 1;
    return [answer];
  });
  assert.equal(pinned?.address, '93.184.216.34');
  assert.equal(asked, 1);
});

test('a first answer that is private is refused, whatever comes after it', async () => {
  await assert.rejects(
    resolveOnceForTest('rebind2.example', async () => [{ address: '10.1.2.3', family: 4 }]),
    /BLOCKED_HOST/,
  );
});

test('a prize with a fee is the advance fee, not the prize', () => {
  const category = matchScam([
    { code: 'MSG_PRIZE', severity: 'high' },
    { code: 'MSG_PAYMENT_ASK', severity: 'high' },
    { code: 'MSG_ADVANCED_FEE', severity: 'high' },
  ]);
  assert.ok(category);
  assert.equal(category.slug, 'advanced-fee');
});
