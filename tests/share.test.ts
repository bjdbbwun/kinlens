import test from 'node:test';
import assert from 'node:assert/strict';

import { extractUrl, isSharePath, readSharePayload, shareTargetUnsupported } from '../src/lib/share.ts';

test('a bare link shared from another app is found', () => {
  const payload = readSharePayload('?text=https%3A%2F%2Fglovo.com-refund.info%2F');
  assert.equal(extractUrl(payload), 'https://glovo.com-refund.info/');
});

test('a link inside a paragraph of text is found', () => {
  const text = 'Votre colis est en attente. Payez ici: https://livraison-suivi.xyz/pay?id=42 avant 24h.';
  const payload = readSharePayload(`?text=${encodeURIComponent(text)}`);
  assert.equal(extractUrl(payload), 'https://livraison-suivi.xyz/pay?id=42');
});

test('the separate url parameter is used when the text has none', () => {
  const payload = readSharePayload('?title=Regarde&url=https%3A%2F%2Fattijariwafabank.cn%2F');
  assert.equal(extractUrl(payload), 'https://attijariwafabank.cn/');
});

test('a message with no link has nothing to check, and says so by returning null', () => {
  const payload = readSharePayload('?text=' + encodeURIComponent('Votre compte sera suspendu dans 24 heures, verifiez maintenant.'));
  assert.equal(extractUrl(payload), null);
  assert.equal(payload?.text.includes('suspendu'), true);
});

test('trailing punctuation after a link is not part of the address', () => {
  const payload = readSharePayload('?text=' + encodeURIComponent('Verifiez ici: https://evil.example/login.'));
  assert.equal(extractUrl(payload), 'https://evil.example/login');
});

test('an empty share is not a share', () => {
  assert.equal(readSharePayload(''), null);
  assert.equal(readSharePayload('?title=&text=&url='), null);
});

test('only the declared path counts as the share target', () => {
  assert.equal(isSharePath('/share'), true);
  assert.equal(isSharePath('/share/'), true);
  assert.equal(isSharePath('/'), false);
  assert.equal(isSharePath('/history'), false);
});

test('iOS is reported as unable to share into the app', () => {
  assert.equal(shareTargetUnsupported('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'), true);
  assert.equal(shareTargetUnsupported('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36'), false);
  assert.equal(shareTargetUnsupported('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'), false);
});
