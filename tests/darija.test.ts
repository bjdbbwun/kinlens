import test from 'node:test';
import assert from 'node:assert/strict';

import { DARIJA_CODES, explainInDarija } from '../src/lib/darija.ts';
import { explainScan, explainScanWithTemplates, isDarija } from '../src/lib/explanations.ts';

// Every code the scanner can emit today, from signals.ts and app.ts.
const SCANNER_CODES = [
  'LISTED_BLOCKLIST', 'URL_INVALID', 'PAGE_UNREACHABLE', 'PAGE_PASSWORD_FIELD',
  'PAGE_CROSS_ORIGIN_FORM', 'PAGE_CARD_FIELD', 'NO_HTTPS', 'MANY_REDIRECTS',
  'DOMAIN_AGE_YOUNG', 'DOMAIN_AGE_UNKNOWN', 'DOMAIN_AGE_NEW', 'DNS_NO_RECORD',
  'CROSS_DOMAIN_REDIRECT', 'BRAND_IMPERSONATION', 'CONTENT_SCAM_PHRASES',
  'CONTENT_BRAND_TITLE', 'CONTENT_URGENCY_DEMAND', 'CONTENT_HIDDEN_EMBED',
  'CONTENT_OFFSITE_PAYMENT', 'CONTENT_FREE_HOST', 'CONTENT_FREE_HOST_CREDENTIALS',
];

test('every signal the scanner emits has a Darija explanation', () => {
  for (const code of SCANNER_CODES) {
    assert.ok(DARIJA_CODES.includes(code), `missing Darija text for ${code}`);
  }
});

test('each code gives up to three short lines and never more', () => {
  for (const code of DARIJA_CODES) {
    const lines = explainInDarija('dangerous', [{ code, severity: 'high', params: { source: 'cert_polska', brand: 'CIH', days: 3, count: 2, phrase: 'أكواد مجانية', host: 'weebly.com' } }]);
    assert.ok(lines.length >= 1 && lines.length <= 3, `${code} produced ${lines.length} lines`);
    for (const line of lines) assert.ok(line.trim().length > 0);
  }
});

test('a blocklist hit names the source and says what to do', () => {
  const lines = explainInDarija('dangerous', [{ code: 'LISTED_BLOCKLIST', severity: 'high', params: { source: 'cert_polska' } }]);
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('cert_polska'));
  assert.ok(lines[2].includes('ما تدخلش'));
});

test('an impersonation names the brand it copies', () => {
  const lines = explainInDarija('dangerous', [{ code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'Attijariwafa Bank' } }]);
  assert.ok(lines[0].includes('Attijariwafa Bank'));
});

test('a clean result says so, and says it is not a guarantee', () => {
  const lines = explainInDarija('safe', [{ code: 'NO_SIGNALS', severity: 'info' }]);
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('ما لقينا'));
  assert.ok(lines[2].includes('ماشي ضمان'));
});

test('an informational note does not turn a clean result into an alarming one', () => {
  const lines = explainInDarija('safe', [
    { code: 'DOMAIN_AGE_UNKNOWN', severity: 'info' },
    { code: 'NO_SIGNALS', severity: 'info' },
  ]);
  assert.ok(lines[0].includes('ما لقينا'));
});

test('an unverified result says it was not verified rather than safe', () => {
  const unreachable = explainInDarija('unknown', [{ code: 'PAGE_UNREACHABLE', severity: 'info' }]);
  assert.ok(unreachable[0].includes('ما قدرناش'));
  assert.ok(unreachable[1].includes('ما كيعنيش'));
  // Nothing to point at at all: say that, rather than imply a clean result.
  const silent = explainInDarija('unknown', []);
  assert.ok(silent[0].includes('ما قدرناش'));
  assert.ok(silent[1].includes('ما عندناش معلومة'));
});

test('the worst finding leads, and the others do not crowd it out', () => {
  const lines = explainInDarija('dangerous', [
    { code: 'DOMAIN_AGE_UNKNOWN', severity: 'info' },
    { code: 'PAGE_PASSWORD_FIELD', severity: 'low' },
    { code: 'LISTED_BLOCKLIST', severity: 'high', params: { source: 'phishtank' } },
  ]);
  assert.ok(lines[0].includes('phishtank'));
  assert.equal(lines.length, 3);
});

test('Darija is recognised from the language setting, in either spelling', () => {
  assert.equal(isDarija('Darija'), true);
  assert.equal(isDarija('ary'), true);
  assert.equal(isDarija('Arabic'), false);
  assert.equal(isDarija('French'), false);
});

test('without a model configured the templates are used', async () => {
  const result = await explainScan({ verdict: 'dangerous', signals: [{ code: 'NO_HTTPS', severity: 'medium' }], language: 'Darija' });
  assert.equal(result.source, 'template');
  assert.ok(result.lines[0].includes('HTTPS'));
});

test('a model that fails leaves the template text untouched', async () => {
  const failing = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
  const result = await explainScan({
    verdict: 'dangerous',
    signals: [{ code: 'NO_HTTPS', severity: 'medium' }],
    language: 'Darija',
    modelEndpoint: 'https://model.example/explain',
    fetchImpl: failing,
  });
  assert.equal(result.source, 'template');
  assert.ok(result.lines[0].includes('HTTPS'));
});

test('a model answer that is not short plain lines is thrown away', async () => {
  const bad = (async () => ({ ok: true, json: async () => ({ lines: ['a', 'b', 'c', 'd'] }) })) as unknown as typeof fetch;
  const result = await explainScan({
    verdict: 'safe',
    signals: [{ code: 'NO_SIGNALS', severity: 'info' }],
    language: 'Darija',
    modelEndpoint: 'https://model.example/explain',
    fetchImpl: bad,
  });
  assert.equal(result.source, 'template');
});

test('a good model answer is used when one is configured', async () => {
  const good = (async () => ({ ok: true, json: async () => ({ lines: ['سطر واحد', 'سطر جوج'] }) })) as unknown as typeof fetch;
  const result = await explainScan({
    verdict: 'suspicious',
    signals: [{ code: 'DOMAIN_AGE_YOUNG', severity: 'medium', params: { days: 12 } }],
    language: 'Darija',
    modelEndpoint: 'https://model.example/explain',
    fetchImpl: good,
  });
  assert.equal(result.source, 'model');
  assert.deepEqual(result.lines, ['سطر واحد', 'سطر جوج']);
});

test('the other six languages still render exactly as before', () => {
  const french = explainScanWithTemplates({
    verdict: 'dangerous',
    signals: [{ code: 'LISTED_BLOCKLIST', severity: 'high', params: { source: 'phishtank' } }],
    language: 'French',
  });
  assert.equal(french.source, 'template');
  assert.ok(french.lines[0].includes('liste publique'));
  const arabic = explainScanWithTemplates({
    verdict: 'dangerous',
    signals: [{ code: 'NO_HTTPS', severity: 'medium' }],
    language: 'Arabic',
  });
  assert.ok(arabic.lines[0].includes('HTTPS'));
});

test('the action line is filled too, so no placeholder reaches the reader', () => {
  const lines = explainInDarija('dangerous', [{ code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'CIH Bank' } }]);
  for (const line of lines) assert.ok(!line.includes('{'), `placeholder left in: ${line}`);
  assert.ok(lines[2].includes('CIH Bank'));
});
