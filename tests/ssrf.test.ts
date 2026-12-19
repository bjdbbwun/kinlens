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

// The audit found the mapped-IPv6 check only matched the dotted form, so the
// hex spelling walked past it. These are the forms it named, each one held.

test('an IPv4 address wearing an IPv6 coat is still that IPv4 address', () => {
  for (const form of [
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    '::ffff:169.254.169.254',
    '[::ffff:127.0.0.1]',
    '0:0:0:0:0:ffff:7f00:1',
    '::ffff:10.0.0.1',
  ]) {
    assert.equal(isPrivateAddress(form), true, form);
  }
});

test('the IPv6 ranges that reach a private network are blocked', () => {
  for (const form of [
    '::', '::1', '0:0:0:0:0:0:0:1',
    '100::1',
    '2001::1', '2001:db8::1',
    '2002:7f00:1::', '2002:a9fe:a9fe::',
    'fc00::1', 'fd12:3456:789a::1',
    'fe80::1', 'ff02::1',
  ]) {
    assert.equal(isPrivateAddress(form), true, form);
  }
});

test('a public IPv6 address is not blocked', () => {
  assert.equal(isPrivateAddress('2606:4700:4700::1111'), false);
  assert.equal(isPrivateAddress('2a02:26f0:3500::1'), false);
});

// The re-audit found the NAT64 prefix dropped in the IPv6 rewrite: 64:ff9b::/96
// carries an IPv4 address in its last two hextets, so 64:ff9b::7f00:1 is
// 127.0.0.1 in a form that reads as a public address.
test('a NAT64 address is judged by the IPv4 address inside it', () => {
  assert.equal(isPrivateAddress('64:ff9b::7f00:1'), true);
  assert.equal(isPrivateAddress('64:ff9b::a00:1'), true);
  assert.equal(isPrivateAddress('64:ff9b::a9fe:a9fe'), true);
  assert.equal(isPrivateAddress('64:ff9b::808:808'), false);
  assert.equal(isPrivateAddress('64:ff9b::5db8:d822'), false);
});
