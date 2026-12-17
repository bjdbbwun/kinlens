import test from 'node:test';
import assert from 'node:assert/strict';

import { isThreatTableStale, parseDohAnswer, parseFeed, THREAT_TABLE_MAX_AGE_HOURS } from '../ingest.ts';

test('domain feeds drop comments, blanks and junk', () => {
  const body = `# comment
// another comment

bad-domain.example
*.wildcard.example
.bare.example
not a domain line
bad-domain.example
`;
  const entries = parseFeed('domains', body);
  assert.deepEqual(
    entries.map((e) => e.entry),
    ['bad-domain.example', 'wildcard.example', 'bare.example'],
  );
});

test('url feeds keep the host and normalise the url', () => {
  const body = `https://Evil.Example/login?x=1
http://evil.example/phish/
not a url
ftp://evil.example/file
`;
  const entries = parseFeed('urls', body);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], { entry: 'https://evil.example/login?x=1', host: 'evil.example' });
  assert.deepEqual(entries[1], { entry: 'http://evil.example/phish', host: 'evil.example' });
});

test('hosts feeds read the hostname and skip the machine entries', () => {
  const body = `# hosts file
127.0.0.1 localhost
127.0.0.1 localhost.localdomain
255.255.255.255 broadcasthost
0.0.0.0 ads.example.com  # tracker
0.0.0.0 malware.example
::1 ip6-localhost
`;
  const entries = parseFeed('hosts', body);
  assert.deepEqual(
    entries.map((e) => e.entry),
    ['ads.example.com', 'malware.example'],
  );
});

test('a table with no successful pull is stale', () => {
  assert.equal(isThreatTableStale(null), true);
  assert.equal(isThreatTableStale(undefined), true);
  assert.equal(isThreatTableStale('not-a-date'), true);
});

test('the table goes stale after the documented window, not before', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const fresh = new Date(now - 2 * 3600 * 1000).toISOString();
  const old = new Date(now - (THREAT_TABLE_MAX_AGE_HOURS + 1) * 3600 * 1000).toISOString();
  assert.equal(isThreatTableStale(fresh, now), false);
  assert.equal(isThreatTableStale(old, now), true);
});

test('DNS answers are read as resolves, no record, or unknown', () => {
  assert.equal(parseDohAnswer({ Status: 0, Answer: [{ data: '1.2.3.4' }] }), 'resolves');
  assert.equal(parseDohAnswer({ Status: 0, Answer: [] }), 'no-record');
  assert.equal(parseDohAnswer({ Status: 3 }), 'no-record');
  assert.equal(parseDohAnswer({ Status: 2 }), 'unknown');
  assert.equal(parseDohAnswer(null), 'unknown');
  assert.equal(parseDohAnswer('nonsense'), 'unknown');
});
