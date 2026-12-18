import test from 'node:test';
import assert from 'node:assert/strict';

import { renderReasons } from '../src/lib/reasons.ts';

test('a content finding renders as one plain sentence', () => {
  const lines = renderReasons(
    [{ code: 'CONTENT_BRAND_TITLE', severity: 'high', params: { brand: 'Attijariwafa Bank' } }],
    'English',
  );
  assert.deepEqual(lines, ['The page title says Attijariwafa Bank. The site does not belong to them.']);
});

test('a free host finding carries the host through', () => {
  const lines = renderReasons(
    [{ code: 'CONTENT_FREE_HOST_CREDENTIALS', severity: 'high', params: { host: 'wixsite.com' } }],
    'English',
  );
  assert.match(lines[0], /wixsite\.com/);
  assert.match(lines[0], /asks for a password/);
});

test('an unknown code renders nothing rather than a guess', () => {
  assert.deepEqual(renderReasons([{ code: 'NOT_A_CODE', severity: 'info' }], 'English'), []);
});
