import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateAddress, assertPublicHost } from '../signals.ts';

// The four literal strings the old check compared against were the whole guard.
test('loopback, metadata and private ranges are refused', () => {
  for (const ip of [
    '127.0.0.1', '127.0.0.2', '0.0.0.0', '10.1.2.3', '172.16.0.5', '172.31.255.254',
    '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1',
  ]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
});

test('public addresses are allowed', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700:4700::1111']) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test('a decimal IP is refused, not treated as a name', async () => {
  await assert.rejects(() => assertPublicHost('2130706433'), /BLOCKED_HOST/);
});

test('localhost and its subdomains are refused', async () => {
  await assert.rejects(() => assertPublicHost('localhost'), /BLOCKED_HOST/);
  await assert.rejects(() => assertPublicHost('db.localhost'), /BLOCKED_HOST/);
});

test('a public name resolves and passes', async () => {
  await assertPublicHost('example.com');
});
