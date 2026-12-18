import test from 'node:test';
import assert from 'node:assert/strict';

import { isThreatTableStale, MAX_ENTRY_LENGTH, parseCsvRow, parseDohAnswer, parseFeed, THREAT_TABLE_MAX_AGE_HOURS } from '../ingest.ts';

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

test('csv rows survive quoted commas and doubled quotes', () => {
  assert.deepEqual(parseCsvRow('1,"a,b","say ""hi"""'), ['1', 'a,b', 'say "hi"']);
  assert.deepEqual(parseCsvRow('plain,two'), ['plain', 'two']);
});

test('csv feeds read the url column and ignore the rest of the row', () => {
  const body = `phish_id,url,detail,submission_time
1,http://evil.example/login,http://www.phishtank.com/x,2026-12-17T20:50:50+00:00
2,"http://worse.example/a,b?q=1",http://www.phishtank.com/y,2026-12-17T20:50:51+00:00
3,http://evil.example/login,http://www.phishtank.com/z,2026-12-17T20:50:52+00:00
`;
  const entries = parseFeed('csv', body);
  assert.deepEqual(
    entries.map((e) => e.entry),
    ['http://evil.example/login', 'http://worse.example/a,b?q=1'],
  );
  assert.deepEqual(entries.map((e) => e.host), ['evil.example', 'worse.example']);
});

test('a csv feed without a url column yields nothing rather than guessing', () => {
  const body = `id,address\n1,http://evil.example/\n`;
  assert.deepEqual(parseFeed('csv', body), []);
});

test('an over-long url is dropped, not widened to its whole host', () => {
  // Keying it by host made one reported page condemn everything the host
  // serves: a phishtank entry for a google.com/amp link made google.com a
  // known-bad domain. A url feed may only report the address it reported.
  const long = `https://evil.example/${'a'.repeat(MAX_ENTRY_LENGTH + 50)}`;
  assert.equal(parseFeed('urls', long).length, 0);
  // A domain feed still keys by host, which is the whole domain by definition.
  const domain = parseFeed('domains', 'bad.example');
  assert.deepEqual(domain[0], { entry: 'bad.example', host: 'bad.example' });
});
