import test from 'node:test';
import assert from 'node:assert/strict';

import { SCAM_TAXONOMY, formatLoss, matchScam, scamLine } from '../src/lib/scam-taxonomy.ts';

test('every row carries the report figures and no invented ones', () => {
  assert.equal(SCAM_TAXONOMY.length, 25);
  for (const row of SCAM_TAXONOMY) {
    assert.ok(row.complaints2025 > 0, row.slug);
    assert.ok(row.losses2025 > 0, row.slug);
    assert.ok(row.mechanism.length > 60, row.slug);
  }
});

test('the investment figure is the one in the report', () => {
  const investment = SCAM_TAXONOMY.find((c) => c.slug === 'investment');
  assert.ok(investment);
  assert.equal(investment.losses2025, 3519296354);
  assert.equal(investment.complaints2025, 16926);
});

test('a brand impersonation names phishing, and says what it cost', () => {
  const category = matchScam([{ code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'paypal' } }]);
  assert.ok(category);
  assert.equal(category.slug, 'phishing');
  assert.match(scamLine(category), /^This is a fake login page\. People over 60 lost \$77 million to it in 2025 \(FBI IC3 2025 Internet Crime Report\)\.$/);
});

test('a Darija reader gets the whole line in Darija, with the same figure', () => {
  const category = matchScam([{ code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'paypal' } }]);
  assert.ok(category);
  assert.equal(
    scamLine(category, 'Arabic'),
    'هادي صفحة دخول مزيفة. الناس اللي فوق 60 عام خسرو $77 مليون فيها فـ2025 (FBI IC3 2025 Internet Crime Report).',
  );
});

test('a finding that maps to nothing gets no line', () => {
  assert.equal(matchScam([{ code: 'NO_HTTPS', severity: 'medium' }]), null);
  assert.equal(matchScam([{ code: 'DOMAIN_AGE_UNKNOWN', severity: 'info' }]), null);
});

test('the most expensive honest match wins', () => {
  const category = matchScam([
    { code: 'CONTENT_SCAM_PHRASES', severity: 'medium', params: { phrase: 'cracked premium' } },
    { code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'paypal' } },
  ]);
  assert.ok(category);
  assert.equal(category.slug, 'phishing');
});

test('losses read in the unit a person uses', () => {
  assert.equal(formatLoss(3519296354), '$3.5 billion');
  assert.equal(formatLoss(77020936), '$77 million');
});
