// The four coverage gaps measured on the live site: a feed hit we overruled on
// shared brand hosting, a file answered as if it were a page, a wall judged as
// if it were the page, and a wallet pattern that matched a word.
import test from 'node:test';
import assert from 'node:assert/strict';

import { decideVerdict, detectWall, fileKindOf } from '../signals.ts';
import { detectWalletAddresses } from '../src/lib/wallet.ts';

const signal = (code: string, severity: any, params?: Record<string, string | number>) => ({ code, severity, params });

test('a downgraded blocklist hit is kept in the evidence and stops being an accusation', () => {
  const hit = signal('LISTED_BLOCKLIST', 'low', { source: 'feed', downgraded: 'the brand owns this domain' });
  const report = decideVerdict([hit, signal('FEED_ERROR_BRAND_OWNED', 'info', { brand: 'google' })], true, []);
  assert.equal(report.verdict, 'safe');
  // The hit itself is still there: a blocklist we delete is a blocklist we cannot audit.
  assert.equal(hit.code, 'LISTED_BLOCKLIST');
});

test('a blocklist hit that was not downgraded is still dangerous', () => {
  const report = decideVerdict([signal('LISTED_BLOCKLIST', 'high', { source: 'feed' })], true, []);
  assert.equal(report.verdict, 'dangerous');
});

test('a file is named for what it is', () => {
  assert.equal(fileKindOf('application/pdf', 'https://example.com/a.pdf'), 'pdf');
  assert.equal(fileKindOf('image/png', 'https://example.com/logo.png'), 'image');
  assert.equal(fileKindOf('application/zip', 'https://example.com/a.zip'), 'archive');
  // Never reached for html: inspectPage only asks once the host has said it is
  // not sending a page. Anything else it cannot name is still a file.
  assert.equal(fileKindOf('application/octet-stream', 'https://example.com/download'), 'other');
});

test('a sign-in screen is a wall, an article that mentions signing in is not', () => {
  assert.equal(detectWall('log in to continue', 'sign in - google accounts', 'log in to continue'), true);
  assert.equal(detectWall('<div id="root"></div> please enable javascript', '', 'please enable javascript to continue'), true);
  // A JavaScript shell: a large payload, nothing readable.
  assert.equal(detectWall('<html>'.padEnd(30000, 'x'), 'x', '{"require":[["scheduledServerJS"]]}'), true);
  // An article that mentions signing in further down is an article.
  const article = `<article>${'a long piece about how phishing works and why you should sign in carefully. '.repeat(400)}</article>`;
  assert.equal(detectWall(article, 'how to spot a phishing page', article), false);
});

test('a word is not a wallet address', () => {
  // The exact string that made every WhatsApp link carry a wallet finding.
  assert.deepEqual(detectWalletAddresses('["cr:3603",["unmountconcurrentcomponentontransition"],{"__rc":[1]}]'), []);
  // A long number in a path is not one either.
  assert.deepEqual(detectWalletAddresses('https://wa.me/212698773138 1234567890123456789012345678901234567890123'), []);
  // A real one still is.
  const real = detectWalletAddresses('send to 0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063 now');
  assert.equal(real.length, 1);
  assert.equal(real[0].chain, 'ethereum');
});
