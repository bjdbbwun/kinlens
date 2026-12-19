import test from 'node:test';
import assert from 'node:assert/strict';
import { readMoneyTarget, looksLikeMoneyTarget, formatMoneyTarget, isReportReason } from '../src/lib/money-target.ts';

// One number, five written forms. All of them have to land on one row, or a
// report filed in one form never shows up when someone types another.
test('the same mobile number in five forms normalises to one value', () => {
  const forms = ['0612345678', '06 12 34 56 78', '+212612345678', '+212 6 12 34 56 78', '00212612345678'];
  const values = forms.map((form) => readMoneyTarget(form));
  for (const result of values) {
    assert.ok(result, 'parsed');
    assert.equal(result.kind, 'phone');
    assert.equal(result.value, '+212612345678');
  }
});

test('a landline and a 07 mobile normalise too', () => {
  assert.equal(readMoneyTarget('0522 22 33 44')?.value, '+212522223344');
  assert.equal(readMoneyTarget('07-00-11-22-33')?.value, '+212700112233');
});

test('a RIB with spaces and an IBAN of the same account are one value', () => {
  const rib = '011780000012345678901234';
  const iban = 'MA64011780000012345678901234';
  const a = readMoneyTarget(rib);
  const b = readMoneyTarget(iban);
  assert.ok(a && b);
  assert.equal(a.kind, 'account');
  assert.equal(a.value, rib);
  assert.equal(b.value, rib);
  const spaced = readMoneyTarget('0117 8000 0012 3456 7890 1234');
  assert.equal(spaced?.value, rib);
});

test('a wrong-length account is refused, not guessed', () => {
  assert.equal(readMoneyTarget('01178000001234567890123'), null);
  assert.equal(readMoneyTarget('MA6401178000001234567890123'), null);
});

test('a link is its own kind, and the digits inside it are not a phone', () => {
  // Since the public report pages, a link is a target too. What must not happen
  // is the number in its path being read as the phone number of the report.
  const link = readMoneyTarget('https://example.com/0612345678');
  assert.equal(link?.kind, 'link');
  assert.equal(link?.value, 'https://example.com/0612345678');
  assert.equal(looksLikeMoneyTarget('https://example.com/'), false);
  assert.equal(looksLikeMoneyTarget('0612345678'), true);
});

test('a tracking parameter does not make a second page', () => {
  assert.equal(
    readMoneyTarget('https://example.com/offre?utm_source=fb&utm_medium=cpc&fbclid=abc')?.value,
    'https://example.com/offre',
  );
  assert.equal(
    readMoneyTarget('https://example.com/offre?utm_campaign=x&id=42')?.value,
    'https://example.com/offre?id=42',
  );
});

test('the same page written two ways is one row', () => {
  assert.equal(readMoneyTarget('https://WWW.Example.com/')?.value, 'https://example.com');
  assert.equal(readMoneyTarget('www.example.com')?.value, 'https://example.com');
  assert.equal(readMoneyTarget('https://example.com/page/')?.value, 'https://example.com/page');
  assert.equal(readMoneyTarget('https://example.com/p?a=1')?.value, 'https://example.com/p?a=1');
});

test('the display form is readable back', () => {
  const target = readMoneyTarget('0612345678')!;
  assert.equal(formatMoneyTarget(target), '+212 612 345 678');
});

test('only the fixed reasons are accepted', () => {
  assert.equal(isReportReason('asked_money'), true);
  assert.equal(isReportReason('whatever'), false);
});
