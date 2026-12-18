import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMessage } from '../src/lib/message-check.ts';
import { parseMoroccanNumbers } from '../src/lib/moroccan-numbers.ts';
import { OFFICIAL_SENDERS, findOfficialSender } from '../src/lib/official-senders.ts';
import { renderReasons } from '../src/lib/reasons.ts';

// A number in a message is a sentence about a channel, never a reason for the
// verdict. These tests hold that line: the scam around an official number stays
// exactly as dangerous as it was without the number.

const SCAM =
  'عاجل: تم إيقاف حسابك البنكي. أكد بيانات بطاقتك الآن عبر الرابط https://cih-secure.example/verify وإلا سيتم إغلاق حسابك.';

test('an official number inside a scam message does not lower the risk', () => {
  const without = checkMessage(SCAM, 'ar');
  const withNumber = checkMessage(`${SCAM} اتصل على 4747.`, 'ar');

  assert.equal(without.verdict, 'dangerous');
  assert.equal(withNumber.verdict, without.verdict);
  assert.equal(withNumber.riskScore, without.riskScore);
  assert.equal(withNumber.phone?.code, 'PHONE_OFFICIAL_CHANNEL');
});

test('a number the registry does not hold is reported as not held, nothing more', () => {
  const report = checkMessage('البنك: عيّط ليا على 0661234567 من بعد.', 'ar');

  assert.equal(report.phone?.code, 'PHONE_NOT_IN_REGISTRY');
  assert.equal(report.phone?.params.number, '0661234567');
  assert.equal(report.phone?.params.institution, undefined);
  // A mobile number is not a verdict: the message is ordinary, so it stays ordinary.
  assert.equal(report.verdict, 'clean');
  assert.equal(report.phone?.kind, 'mobile');
});

test('a mobile number in an ordinary message says nothing at all', () => {
  // Someone's cousin's number is not a finding. The sentence only appears when
  // the message is about an institution.
  const report = checkMessage('مرحبا، عيّط ليا على 0661234567 من بعد.', 'ar');
  assert.equal(report.phone, null);
  assert.equal(report.verdict, 'clean');
});

test('the sentence names the institution and says a match is not a sender', () => {
  const report = checkMessage('اتصل على 4747 للتأكيد.', 'ar');
  const line = renderReasons(
    [{ code: report.phone!.code, severity: 'info', params: report.phone!.params }],
    'Arabic',
    1,
  )[0];

  assert.match(line, /4747/);
  assert.match(line, /CIH/);
  assert.match(line, /ما كيتبتش بلي الرسالة جات منهم/);
});

test('a short code is a short code, not an incomplete mobile number', () => {
  const [code] = parseMoroccanNumbers('اتصل على 4747');
  assert.equal(code.kind, 'short');
  assert.equal(code.national, null);
  assert.equal(code.digits, '4747');
  assert.equal(code.called, true);
});

test('the same number written nationally and internationally is one number', () => {
  const national = parseMoroccanNumbers('0522060000')[0];
  const international = parseMoroccanNumbers('+212 522 06 00 00')[0];

  assert.equal(national.national, '0522060000');
  assert.equal(international.national, national.national);
  assert.equal(international.e164, '+212522060000');
  assert.equal(findOfficialSender(national)?.id, findOfficialSender(international)?.id);
  assert.equal(findOfficialSender(national)?.institution, 'Banque Centrale Populaire');
});

test('mobile, fixed and non-geographic are told apart from the numbering plan', () => {
  assert.equal(parseMoroccanNumbers('0661234567')[0].kind, 'mobile');
  assert.equal(parseMoroccanNumbers('0771234567')[0].kind, 'mobile');
  assert.equal(parseMoroccanNumbers('0522060000')[0].kind, 'fixed');
  assert.equal(parseMoroccanNumbers('0801008100')[0].kind, 'non-geographic');
});

test('a mobile number published by an institution is still an official channel', () => {
  // MAMDA and MCMA publish mobile numbers as their own contact lines.
  const report = checkMessage('MAMDA: عيّط على 0666151515.', 'ar');
  assert.equal(report.phone?.code, 'PHONE_OFFICIAL_CHANNEL');
  assert.equal(report.phone?.params.institution, 'MAMDA');
});

test('a message with no number gets no sentence', () => {
  assert.equal(checkMessage('سلام، غادي نوصل للدار على السابعة.', 'ar').phone, null);
  assert.equal(checkMessage('Running ten minutes late, start without me.', 'en').phone, null);
});

test('a price is not a number to call', () => {
  assert.equal(checkMessage('الثمن 4500 درهم.', 'ar').phone, null);
  // 121 is Orange's short code, and here it is a price.
  assert.equal(checkMessage('الثمن 121 درهم.', 'ar').phone, null);
});

test('a number inside a link is part of the address, not a number to call', () => {
  assert.equal(checkMessage('شوف https://cih-4747.example/pay', 'ar').phone, null);
});

test('every registry entry carries an official source and the day it was read', () => {
  for (const sender of OFFICIAL_SENDERS) {
    assert.match(sender.source, /^https:\/\//, sender.id);
    assert.match(sender.verifiedAt, /^\d{4}-\d{2}-\d{2}$/, sender.id);
    assert.ok(sender.institution.length > 0, sender.id);
    assert.ok(sender.purpose.length > 0 && sender.purposeAr.length > 0, sender.id);
    assert.ok(/^0[5-8]\d{8}$/.test(sender.national) || /^\d{3,5}$/.test(sender.national), sender.id);
    if (sender.e164) assert.equal(sender.e164, `+212${sender.national.slice(1)}`, sender.id);
    else assert.ok(sender.national.length <= 5, sender.id);
  }
});

test('no two entries claim the same number', () => {
  const seen = new Set<string>();
  for (const sender of OFFICIAL_SENDERS) {
    assert.ok(!seen.has(sender.national), `${sender.national} appears twice`);
    seen.add(sender.national);
  }
});

test('the three numbers verified from the brief are in the registry', () => {
  const numbers = OFFICIAL_SENDERS.map((sender) => sender.national);
  assert.ok(numbers.includes('4747'));       // CIH
  assert.ok(numbers.includes('0522588888')); // Attijariwafa
  assert.ok(numbers.includes('0522060000')); // Banque Populaire, lost and stolen cards
});
