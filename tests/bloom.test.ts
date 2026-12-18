import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBloom, bloomHas, serializeBloom, parseBloom, bloomParams, bloomKey } from '../src/lib/bloom.ts';

const sample = Array.from({ length: 2000 }, (_, i) => `bad-${i}.example`);

test('every key that went in is found', () => {
  const filter = buildBloom(sample);
  for (const key of sample) assert.equal(bloomHas(filter, key), true, key);
});

test('the filter is small and the false positive rate stays near the target', () => {
  const filter = buildBloom(sample, 0.01);
  const probes = Array.from({ length: 5000 }, (_, i) => `good-${i}.example`);
  const wrong = probes.filter((key) => bloomHas(filter, key)).length;
  const rate = wrong / probes.length;
  assert.ok(rate < 0.02, `false positive rate ${rate}`);
  const { m, k } = bloomParams(sample.length, 0.01);
  assert.ok(k >= 5 && k <= 8, `k=${k}`);
  assert.ok(filter.bits.length <= Math.ceil(m / 8) + 1);
});

test('a serialized filter reads back identical', () => {
  const filter = buildBloom(sample);
  const parsed = parseBloom(serializeBloom(filter));
  assert.ok(parsed);
  assert.equal(parsed.m, filter.m);
  assert.equal(parsed.k, filter.k);
  assert.equal(parsed.count, filter.count);
  for (const key of sample.slice(0, 200)) assert.equal(bloomHas(parsed, key), true, key);
});

test('a corrupted file is refused instead of answering wrongly', () => {
  const bytes = serializeBloom(buildBloom(sample));
  assert.equal(parseBloom(new Uint8Array([1, 2, 3, 4])), null);
  const truncated = bytes.slice(0, bytes.length - 10);
  assert.equal(parseBloom(truncated), null);
});

test('www and case do not change the key', () => {
  assert.equal(bloomKey('WWW.Bad.Example.'), 'bad.example');
  const filter = buildBloom(['bad.example']);
  assert.equal(bloomHas(filter, 'www.bad.example'), true);
  assert.equal(bloomHas(filter, 'BAD.EXAMPLE'), true);
});
