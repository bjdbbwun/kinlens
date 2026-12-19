import test from 'node:test';
import assert from 'node:assert/strict';
import { renderReportPage } from '../src/lib/public-report-page.ts';

const origin = 'https://sussbury.vercel.app';

test('the page says how many people reported, and never gives a verdict', () => {
  const html = renderReportPage({
    value: '+212612345678',
    display: '+212 612 345 678',
    kind: 'phone',
    summary: { count: 12, firstAt: '2026-12-01T10:00:00Z', lastAt: '2026-12-18T09:00:00Z', reasons: { asked_money: 9, fake_seller: 3 } },
    origin,
  });

  assert.match(html, /<title>12 بلاغاً/);
  assert.match(html, /name="description" content="12 شخصاً أبلغوا/);
  assert.match(html, /dir="rtl"/);
  assert.match(html, /<b>12<\/b>/);
  assert.match(html, /طلب مالاً/);
  // The page reports what people said. It never calls the number a scam.
  assert.ok(!/مزور|مزيفة|نصب|احتيال|مشبوه/.test(html), 'the page must not accuse');
});

test('a value with three reports or more carries the banner, and one with fewer does not', () => {
  const withBanner = renderReportPage({
    value: '0612345678', display: '0612345678', kind: 'phone',
    summary: { count: 3, firstAt: null, lastAt: '2026-12-18T09:00:00Z', reasons: {} },
    origin,
  });
  const without = renderReportPage({
    value: '0612345678', display: '0612345678', kind: 'phone',
    summary: { count: 2, firstAt: null, lastAt: '2026-12-18T09:00:00Z', reasons: {} },
    origin,
  });
  assert.match(withBanner, /ثلاثة أشخاص أبلغوا عن هذه القيمة على الأقل/);
  assert.match(withBanner, /وليس حكماً عليها/);
  assert.ok(!/ثلاثة أشخاص/.test(without));
});

test('a value nobody reported still has a page, and says so', () => {
  const html = renderReportPage({
    value: 'https://example.com', display: 'https://example.com', kind: 'link',
    summary: { count: 0, firstAt: null, lastAt: null, reasons: {} },
    origin,
    indexable: true,
  });
  assert.match(html, /لا يوجد أي بلاغ بعد/);
  assert.match(html, /name="robots" content="index,follow"/);
  assert.match(html, /rel="canonical" href="https:\/\/sussbury.vercel.app\/r\/https%3A%2F%2Fexample.com"/);
});

test('the page leads with reporting, and keeps checking second', () => {
  const html = renderReportPage({
    value: '+212612345678', display: '+212 612 345 678', kind: 'phone',
    summary: { count: 1, firstAt: null, lastAt: null, reasons: {} }, origin, indexable: true,
  });
  assert.match(html, /\/\?report=%2B212612345678/);
  assert.match(html, /بلّغ عن هذا الرقم/);
  assert.match(html, /افحص رابطاً أو رقماً/);
});

test('by default the page asks not to be indexed and carries no social tags', () => {
  const html = renderReportPage({
    value: '+212612345678', display: '+212 612 345 678', kind: 'phone',
    summary: { count: 4, firstAt: null, lastAt: null, reasons: {} }, origin,
  });
  assert.match(html, /name="robots" content="noindex,nofollow"/);
  assert.ok(!html.includes('rel="canonical"'));
  assert.ok(!html.includes('og:title'));
});

test('what someone typed is escaped, not injected', () => {
  const html = renderReportPage({
    value: '+212612345678',
    display: '<script>alert(1)</script>',
    kind: 'phone',
    summary: { count: 1, firstAt: null, lastAt: null, reasons: {} },
    origin,
  });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /&lt;script&gt;/);
});
