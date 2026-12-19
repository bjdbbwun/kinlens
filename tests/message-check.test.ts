import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMessage, normalizeMessageLanguage } from '../src/lib/message-check.ts';

// One scam and one ordinary message per language. The scam is the shape that
// arrives by SMS in that country: a blocked account, a fee, a link. The
// ordinary one is the message people actually send each other.

test('Arabic: a blocked-account SMS is dangerous', () => {
  const report = checkMessage(
    'عاجل: تم إيقاف حسابك البنكي. أكد بيانات بطاقتك الآن عبر الرابط https://cih-secure.example/verify وإلا سيتم إغلاق حسابك.',
    'ar',
  );
  assert.equal(report.verdict, 'dangerous');
  assert.equal(report.link, 'https://cih-secure.example/verify');
  assert.ok(report.signals.some((s) => s.code === 'MSG_CREDENTIAL_ASK'));
});

test('Arabic: a family message is clean', () => {
  const report = checkMessage('سلام، غادي نوصل للدار على الساعة السابعة. واش خاصك شي حاجة من السوق؟', 'ar');
  assert.equal(report.verdict, 'clean');
  assert.deepEqual(report.signals.map((s) => s.code), ['MSG_NOTHING_FOUND']);
});

test('English: a delivery-fee SMS is dangerous', () => {
  const report = checkMessage(
    'Your parcel is held at customs. Pay the clearance fee of 12 USD within 24 hours or it will be returned: https://parcel-fee.example/pay',
    'en',
  );
  assert.equal(report.verdict, 'dangerous');
  assert.ok(report.signals.some((s) => s.code === 'MSG_PAYMENT_ASK'));
});

test('English: a normal work message is clean', () => {
  const report = checkMessage('Running ten minutes late, start without me. I will bring the printed copies.', 'en');
  assert.equal(report.verdict, 'clean');
});

test('French: a suspended-account message is dangerous', () => {
  const report = checkMessage(
    'Urgent: votre compte sera suspendu. Confirmez votre mot de passe et vos coordonnées bancaires sur https://compte-securise.example',
    'fr',
  );
  assert.equal(report.verdict, 'dangerous');
});

test('French: a dinner message is clean', () => {
  const report = checkMessage('On se retrouve à 20h au restaurant ? Je réserve pour quatre.', 'fr');
  assert.equal(report.verdict, 'clean');
});

test('Spanish: a prize message is dangerous', () => {
  const report = checkMessage(
    '¡Ha ganado un premio! Para reclamarlo confirme sus datos de la tarjeta en https://premio.example antes de 24 horas.',
    'es',
  );
  assert.equal(report.verdict, 'dangerous');
});

test('Spanish: a normal message is clean', () => {
  const report = checkMessage('Te espero en la puerta a las seis, lleva el paraguas.', 'es');
  assert.equal(report.verdict, 'clean');
});

test('German: a blocked-card message is dangerous', () => {
  const report = checkMessage(
    'Dringend: Ihre Karte wird gesperrt. Bestätigen Sie Ihre Kartennummer und Ihr Passwort unter https://karte-sicher.example',
    'de',
  );
  assert.equal(report.verdict, 'dangerous');
});

test('German: an ordinary message is clean', () => {
  const report = checkMessage('Ich bin um acht zu Hause, sollen wir zusammen kochen?', 'de');
  assert.equal(report.verdict, 'clean');
});

test('Dutch: a payment request is dangerous', () => {
  const report = checkMessage(
    'Dringend: maak 250 euro over voor de vrijgave van je pakket, anders wordt je account geblokkeerd. https://pakket.example/betaal',
    'nl',
  );
  assert.equal(report.verdict, 'dangerous');
});

test('Dutch: an ordinary message is clean', () => {
  const report = checkMessage('Ik ben iets later, de trein heeft vertraging. Tot zo.', 'nl');
  assert.equal(report.verdict, 'clean');
});

test('one weak ask alone is suspicious, not dangerous', () => {
  const report = checkMessage('Congratulations, you have been selected for a reward.', 'en');
  assert.equal(report.verdict, 'suspicious');
});

test('a bare link with no wording is not called dangerous', () => {
  const report = checkMessage('https://example.com/article', 'en');
  // A message that is nothing but a link is the shape of an unsolicited
  // phishing SMS, so it is worth a look, and it is not a verdict.
  assert.equal(report.verdict, 'suspicious');
  assert.ok(report.riskScore !== null && report.riskScore < 65);
});

test('an empty message is empty, not clean', () => {
  const report = checkMessage('   ', 'en');
  assert.equal(report.verdict, 'empty');
  assert.equal(report.riskScore, null);
});

test('language names and codes both resolve', () => {
  assert.equal(normalizeMessageLanguage('Arabic'), 'ar');
  assert.equal(normalizeMessageLanguage('fr-FR'), 'fr');
  assert.equal(normalizeMessageLanguage('nl'), 'nl');
  assert.equal(normalizeMessageLanguage('klingon'), 'en');
});
