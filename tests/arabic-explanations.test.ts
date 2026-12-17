import test from 'node:test';
import assert from 'node:assert/strict';

import { ARABIC_EXPLANATION_CODES, explainInArabic } from '../src/lib/arabic-explanations.ts';
import { explainScan, explainScanWithTemplates, isArabic } from '../src/lib/explanations.ts';

// Every code the scanner can emit today, from signals.ts and app.ts.
const SCANNER_CODES = [
  'LISTED_BLOCKLIST', 'URL_INVALID', 'PAGE_UNREACHABLE', 'PAGE_PASSWORD_FIELD',
  'PAGE_CROSS_ORIGIN_FORM', 'PAGE_CARD_FIELD', 'NO_HTTPS', 'MANY_REDIRECTS',
  'DOMAIN_AGE_YOUNG', 'DOMAIN_AGE_UNKNOWN', 'DOMAIN_AGE_NEW', 'DNS_NO_RECORD',
  'CROSS_DOMAIN_REDIRECT', 'BRAND_IMPERSONATION', 'CONTENT_SCAM_PHRASES',
  'CONTENT_BRAND_TITLE', 'CONTENT_URGENCY_DEMAND', 'CONTENT_HIDDEN_EMBED',
  'CONTENT_OFFSITE_PAYMENT', 'CONTENT_FREE_HOST', 'CONTENT_FREE_HOST_CREDENTIALS',
];

test('every signal the scanner emits has an Arabic explanation', () => {
  for (const code of SCANNER_CODES) {
    assert.ok(ARABIC_EXPLANATION_CODES.includes(code), `missing Arabic text for ${code}`);
  }
});

test('each code gives up to three lines, all filled', () => {
  for (const code of ARABIC_EXPLANATION_CODES) {
    const lines = explainInArabic('dangerous', [{ code, severity: 'high', params: { source: 'cert_polska', brand: 'CIH', days: 3, count: 2, phrase: 'أكواد مجانية', host: 'weebly.com' } }]);
    assert.ok(lines.length >= 1 && lines.length <= 3, `${code} produced ${lines.length} lines`);
    for (const line of lines) {
      assert.ok(line.trim().length > 0);
      assert.ok(!line.includes('{'), `placeholder left in ${code}: ${line}`);
    }
  }
});

test('a blocklist hit names the source and says what to do', () => {
  const lines = explainInArabic('dangerous', [{ code: 'LISTED_BLOCKLIST', severity: 'high', params: { source: 'cert_polska' } }]);
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('cert_polska'));
  assert.ok(lines[2].includes('لا تفتحه'));
});

test('an impersonation names the brand it copies, in the action line too', () => {
  const lines = explainInArabic('dangerous', [{ code: 'BRAND_IMPERSONATION', severity: 'high', params: { brand: 'Attijariwafa Bank' } }]);
  assert.ok(lines[0].includes('Attijariwafa Bank'));
  assert.ok(lines[2].includes('Attijariwafa Bank'));
});

test('a clean result says so, and says it is not a guarantee', () => {
  const lines = explainInArabic('safe', [{ code: 'NO_SIGNALS', severity: 'info' }]);
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('لم نجد'));
  assert.ok(lines[2].includes('ليس ضمانًا'));
});

test('an informational note does not turn a clean result into an alarming one', () => {
  const lines = explainInArabic('safe', [
    { code: 'DOMAIN_AGE_UNKNOWN', severity: 'info' },
    { code: 'NO_SIGNALS', severity: 'info' },
  ]);
  assert.ok(lines[0].includes('لم نجد'));
});

test('an unverified result says it was not verified rather than safe', () => {
  const unreachable = explainInArabic('unknown', [{ code: 'PAGE_UNREACHABLE', severity: 'info' }]);
  assert.ok(unreachable[0].includes('لم نتمكن'));
  const silent = explainInArabic('unknown', []);
  assert.ok(silent[1].includes('لا نملك معلومة'));
});

test('the worst finding leads', () => {
  const lines = explainInArabic('dangerous', [
    { code: 'DOMAIN_AGE_UNKNOWN', severity: 'info' },
    { code: 'PAGE_PASSWORD_FIELD', severity: 'low' },
    { code: 'LISTED_BLOCKLIST', severity: 'high', params: { source: 'phishtank' } },
  ]);
  assert.ok(lines[0].includes('phishtank'));
});

test('Arabic is recognised from the language setting, and Darija is gone', () => {
  assert.equal(isArabic('Arabic'), true);
  assert.equal(isArabic('ar'), true);
  assert.equal(isArabic('Darija'), false);
  assert.equal(isArabic('ary'), false);
});

test('without a model configured the templates are used', async () => {
  const result = await explainScan({ verdict: 'dangerous', signals: [{ code: 'NO_HTTPS', severity: 'medium' }], language: 'Arabic' });
  assert.equal(result.source, 'template');
  assert.ok(result.lines[0].includes('HTTPS'));
});

test('a model that fails leaves the template text untouched', async () => {
  const failing = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
  const result = await explainScan({
    verdict: 'dangerous', signals: [{ code: 'NO_HTTPS', severity: 'medium' }], language: 'Arabic',
    modelEndpoint: 'https://model.example/explain', fetchImpl: failing,
  });
  assert.equal(result.source, 'template');
});

test('a model answer that is not short plain lines is thrown away', async () => {
  const bad = (async () => ({ ok: true, json: async () => ({ lines: ['a', 'b', 'c', 'd'] }) })) as unknown as typeof fetch;
  const result = await explainScan({
    verdict: 'safe', signals: [{ code: 'NO_SIGNALS', severity: 'info' }], language: 'Arabic',
    modelEndpoint: 'https://model.example/explain', fetchImpl: bad,
  });
  assert.equal(result.source, 'template');
});

test('a good model answer is used when one is configured', async () => {
  const good = (async () => ({ ok: true, json: async () => ({ lines: ['سطر أول', 'سطر ثان'] }) })) as unknown as typeof fetch;
  const result = await explainScan({
    verdict: 'suspicious', signals: [{ code: 'DOMAIN_AGE_YOUNG', severity: 'medium', params: { days: 12 } }], language: 'Arabic',
    modelEndpoint: 'https://model.example/explain', fetchImpl: good,
  });
  assert.equal(result.source, 'model');
});

test('the other five languages render exactly as before', () => {
  const french = explainScanWithTemplates({
    verdict: 'dangerous', signals: [{ code: 'LISTED_BLOCKLIST', severity: 'high', params: { source: 'phishtank' } }], language: 'French',
  });
  assert.ok(french.lines[0].includes('liste publique'));
  for (const lang of ['English', 'Spanish', 'German', 'Dutch']) {
    const out = explainScanWithTemplates({ verdict: 'dangerous', signals: [{ code: 'NO_HTTPS', severity: 'medium' }], language: lang });
    assert.equal(out.source, 'template');
    assert.ok(out.lines[0].length > 10, `${lang} produced nothing`);
  }
});
