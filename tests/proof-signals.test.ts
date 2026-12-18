import test from 'node:test';
import assert from 'node:assert/strict';

import { decideVerdict, detectProofAsk, formsInPage, offsiteFormFinding } from '../signals.ts';

test('the asks no legitimate service makes are proof', () => {
  assert.equal(detectProofAsk('Enter your recovery phrase to restore your wallet.')?.code, 'PROOF_SEED_PHRASE');
  assert.equal(detectProofAsk('Please type the 12-word phrase exactly as shown.')?.code, 'PROOF_SEED_PHRASE');
  assert.equal(detectProofAsk('Confirm your card PIN to release the transfer.')?.code, 'PROOF_CARD_PIN');
  assert.equal(detectProofAsk('Pay with a gift card code and send us the number.')?.code, 'PROOF_GIFT_CARD_PAYMENT');
  assert.equal(detectProofAsk('Install AnyDesk so our technician can help you.')?.code, 'PROOF_REMOTE_INSTALL');
  assert.equal(detectProofAsk('Send 0.5 ETH to 0x742d35Cc6634C0532925a3b844Bc454e4438f44e to activate.')?.code, 'PROOF_CRYPTO_PAYMENT');
});

test('the closest legitimate wording stays clean', () => {
  assert.equal(detectProofAsk('Forgot your PIN? Reset it in the app.'), null);
  assert.equal(detectProofAsk('Your PIN is never shared with us.'), null);
  assert.equal(detectProofAsk('Pay with a card or with Apple Pay.'), null);
  assert.equal(detectProofAsk('Download our app from the App Store.'), null);
  assert.equal(detectProofAsk('Never share your seed phrase with anyone, including us.'), null);
});

test('a proof finding decides the verdict on its own', () => {
  const { verdict, riskScore } = decideVerdict([{ code: 'PROOF_SEED_PHRASE', severity: 'proof' }], true);
  assert.equal(verdict, 'dangerous');
  assert.equal(riskScore, 100);
});

test('a page that names a brand and posts the form elsewhere is proof', () => {
  const html = '<form action="https://collect.example.net/harvest" method="post"><input type="password" name="p"></form>';
  const forms = formsInPage(html, 'https://paypal-secure.example.com/login');
  const finding = offsiteFormFinding(forms, 'paypal-secure.example.com', 'paypal');
  assert.ok(finding);
  assert.equal(finding.host, 'example.net');
  assert.equal(finding.proof, true);
  assert.equal(finding.hasPassword, true);
});

test('a form posting to its own host, or to a known receiver, is not a finding', () => {
  const sameHost = formsInPage('<form action="/login"><input type="password"></form>', 'https://www.chase.com/');
  assert.equal(offsiteFormFinding(sameHost, 'www.chase.com', null), null);
  const noAction = formsInPage('<form><input type="password"></form>', 'https://www.chase.com/');
  assert.equal(offsiteFormFinding(noAction, 'www.chase.com', null), null);
  const stripe = formsInPage('<form action="https://checkout.stripe.com/pay/cs_test"><input type="text"></form>', 'https://shop.example.com/');
  assert.equal(offsiteFormFinding(stripe, 'shop.example.com', null), null);
});

test('the message path runs the same proof layer as the page path', async () => {
  const { checkMessage } = await import('../src/lib/message-check.ts');
  const seed = checkMessage('Enter your recovery phrase to restore your wallet and claim the airdrop.', 'en');
  assert.equal(seed.verdict, 'dangerous');
  assert.ok(seed.signals.some((s) => s.code === 'PROOF_SEED_PHRASE' && s.severity === 'proof'));

  const pin = checkMessage('Confirm your card PIN to release the transfer.', 'en');
  assert.equal(pin.verdict, 'dangerous');

  const gift = checkMessage('Pay with a gift card code and send us the number.', 'en');
  assert.equal(gift.verdict, 'dangerous');

  const warning = checkMessage('Never share your recovery phrase with anyone, including us.', 'en');
  assert.notEqual(warning.verdict, 'dangerous');
});

test('a proven owner answers without a body; a lookalike never does', async () => {
  const { isBrandOwnedHost } = await import('../signals.ts');
  assert.equal(isBrandOwnedHost('google.com'), 'google');
  assert.equal(isBrandOwnedHost('login.microsoftonline.com'), 'microsoft');
  assert.equal(isBrandOwnedHost('google-login.example'), null);
  assert.equal(isBrandOwnedHost('paypa1-secure.example'), null);
  assert.equal(isBrandOwnedHost('chase-verify.example'), null);
});
