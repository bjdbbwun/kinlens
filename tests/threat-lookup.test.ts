import test from 'node:test';
import assert from 'node:assert/strict';
import { threatLookupKeys } from '../signals.ts';

// A domain feed stores the bare host, so the host is one of the keys.
test('a lookup tries the exact url and the bare host', () => {
  assert.deepEqual(threatLookupKeys('https://bad-shop.example/login', 'bad-shop.example'), [
    'https://bad-shop.example/login',
    'bad-shop.example',
  ]);
});

// A URL feed stores whole addresses. One reported page must not condemn the
// host: single google.com URLs are reported to PhishTank, and matching on the
// host alone called google.com dangerous.
test('a reported page does not become a hit on another page of the same host', () => {
  const keys = threatLookupKeys('https://www.google.com/', 'www.google.com');
  assert.equal(keys.includes('https://www.google.com/search'), false);
});

test('a trailing slash and a fragment do not change the key', () => {
  assert.deepEqual(threatLookupKeys('https://a.example/x/#top', 'a.example'), [
    'https://a.example/x',
    'a.example',
  ]);
});

test('a url that is only a host keeps both spellings', () => {
  assert.deepEqual(threatLookupKeys('http://a.example/', 'a.example'), ['http://a.example', 'a.example']);
});

test('an unparseable url still looks up the host', () => {
  assert.deepEqual(threatLookupKeys('not a url', 'a.example'), ['a.example']);
});
