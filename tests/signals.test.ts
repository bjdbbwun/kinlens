import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  decideVerdict,
  detectCardField,
  detectCrossOriginForm,
  detectPasswordField,
  inspectPage,
  registrableDomain,
  typosquatBrand,
  type Signal,
} from '../signals.ts';

// ---------------------------------------------------------------------------
// The exact cases from the ten-site sample that came back wrong.
// ---------------------------------------------------------------------------

test('a twitter:card meta tag is not a payment field', () => {
  const html = `<!doctype html><html><head>
    <meta name="twitter:card" content="summary_large_image">
    <meta property="og:title" content="Bricoma">
    </head><body><p>Bricolage et jardinage</p></body></html>`;
  assert.equal(detectCardField(html), false);
});

test('a real card input inside a form still fires', () => {
  const html = `<form method="post" action="/checkout">
    <input type="text" name="cardnumber" placeholder="Numero de carte">
    <input type="text" name="cvv" placeholder="CVV">
  </form>`;
  assert.equal(detectCardField(html), true);
});

test('an autocomplete cc-number input still fires', () => {
  assert.equal(detectCardField('<input autocomplete="cc-number" name="number">'), true);
  assert.equal(detectCardField('<input autocomplete="cc-exp" name="exp">'), true);
});

test('a word that merely contains "card" is not a card field', () => {
  assert.equal(detectCardField('<input type="hidden" name="discard_changes">'), false);
  assert.equal(detectCardField('<p>We accept your card at the door.</p>'), false);
});

test('password fields are read from inputs, not from text', () => {
  assert.equal(detectPasswordField('<input type="password" name="pwd">'), true);
  assert.equal(detectPasswordField('<meta name="description" content="type=password">'), false);
  assert.equal(detectPasswordField('<p>Your password is safe with us</p>'), false);
});

test('apex to www is the same site, not a cross-domain redirect', () => {
  assert.equal(registrableDomain('bricoma.ma'), 'bricoma.ma');
  assert.equal(registrableDomain('www.bricoma.ma'), 'bricoma.ma');
  assert.equal(registrableDomain('www.example.co.ma'), 'example.co.ma');
  assert.equal(registrableDomain('shop.example.co.uk'), 'example.co.uk');
  assert.equal(registrableDomain('shop.example.com'), 'example.com');
});

test('a form posting to another registrable domain fires, a same-site form does not', () => {
  const page = 'https://bricoma.ma/';
  assert.equal(detectCrossOriginForm('<form action="https://www.bricoma.ma/x">', page), false);
  assert.equal(detectCrossOriginForm('<form action="/checkout">', page), false);
  assert.equal(detectCrossOriginForm('<form action="https://cdn.bricoma.ma/x">', page), false);
  assert.equal(detectCrossOriginForm('<form action="https://collect.example.net/x">', page), true);
  // The second form on the page counts too.
  assert.equal(
    detectCrossOriginForm('<form action="/ok"></form><form action="https://elsewhere.example/post"></form>', page),
    true,
  );
});

test('a form posted to a hosted form service is not a cross-domain post', () => {
  const page = 'https://mamouniapalace.com/';
  assert.equal(detectCrossOriginForm('<form action="https://formspree.io/f/xykakoag" method="post">', page), false);
  assert.equal(detectCrossOriginForm('<form action="https://docs.google.com/forms/d/e/x/formResponse">', page), false);
  assert.equal(detectCrossOriginForm('<form action="https://list-manage.com/subscribe/post">', page), false);
  // But an unlisted lookalike still counts.
  assert.equal(detectCrossOriginForm('<form action="https://formspree-forms.example/f/x">', page), true);
});

test('brand impersonation needs a whole label, not a substring', () => {
  assert.equal(typosquatBrand('groups.ma'), null);
  assert.equal(typosquatBrand('startups.ma'), null);
  assert.equal(typosquatBrand('apps.ma'), null);
  assert.equal(typosquatBrand('marjane.ma'), null);
  assert.equal(typosquatBrand('paypal.com'), null);
  assert.equal(typosquatBrand('paypal-login.example.ma'), 'paypal');
  assert.equal(typosquatBrand('secure-paypal.example.ma'), 'paypal');
  assert.equal(typosquatBrand('paypa1.example.ma'), 'paypal');
  assert.equal(typosquatBrand('google.co.ma'), 'google');
});

// ---------------------------------------------------------------------------
// The verdict engine.
// ---------------------------------------------------------------------------

const signal = (code: string, severity: Signal['severity']): Signal => ({ code, severity });

test('nothing found on a page that was read is safe', () => {
  assert.deepEqual(decideVerdict([signal('NO_SIGNALS', 'info')], true, []), { verdict: 'safe', riskScore: 0 });
});

test('a page that could not be opened is unknown, never safe', () => {
  assert.deepEqual(decideVerdict([signal('PAGE_UNREACHABLE', 'info')], false, []), {
    verdict: 'unknown',
    riskScore: null,
  });
});

test('a blocklist that could not be reached is unknown, never safe', () => {
  assert.deepEqual(decideVerdict([signal('NO_SIGNALS', 'info')], true, ['openphish']), {
    verdict: 'unknown',
    riskScore: null,
  });
});

test('one heuristic alone is never dangerous', () => {
  assert.equal(decideVerdict([signal('DOMAIN_AGE_NEW', 'high')], true, []).verdict, 'suspicious');
  assert.equal(decideVerdict([signal('PAGE_CROSS_ORIGIN_FORM', 'high')], true, []).verdict, 'suspicious');
  assert.equal(decideVerdict([signal('BRAND_IMPERSONATION', 'high')], true, []).verdict, 'dangerous');
});

test('a shop that asks for a card is not suspicious for it', () => {
  const verdict = decideVerdict([signal('PAGE_CARD_FIELD', 'low'), signal('PAGE_PASSWORD_FIELD', 'low')], true, []);
  assert.equal(verdict.verdict, 'safe');
});

test('several independent signals can reach dangerous', () => {
  const verdict = decideVerdict(
    [signal('PAGE_CROSS_ORIGIN_FORM', 'high'), signal('DOMAIN_AGE_NEW', 'high')],
    true,
    [],
  );
  assert.equal(verdict.verdict, 'dangerous');
});

test('a blocklist hit is dangerous even with nothing else', () => {
  assert.equal(decideVerdict([signal('LISTED_BLOCKLIST', 'high')], true, []).verdict, 'dangerous');
});

test('an ordinary shop with a redirect is still safe', () => {
  const verdict = decideVerdict([signal('PAGE_CARD_FIELD', 'low'), signal('DOMAIN_AGE_UNKNOWN', 'info')], true, []);
  assert.equal(verdict.verdict, 'safe');
});

// ---------------------------------------------------------------------------
// The fetch path itself: these run against a local server, no internet.
// ---------------------------------------------------------------------------

async function withServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
  run: (base: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('inspectPage parses a real page: meta tag ignored, card input found, same-site redirect not cross-domain', async () => {
  await withServer(
    (req, res) => {
      if (req.url === '/shop') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(`<html><head><meta name="twitter:card" content="summary"></head>
          <body><form action="/pay"><input name="cardnumber"></form></body></html>`);
        return;
      }
      if (req.url === '/plain') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(`<html><head><meta name="twitter:card" content="summary"></head><body>Bonjour</body></html>`);
        return;
      }
      res.writeHead(301, { location: '/plain' });
      res.end();
    },
    async (base) => {
      const shop = await inspectPage(`${base}/shop`);
      assert.equal(shop.reached, true);
      assert.equal(shop.cardField, true);
      assert.equal(shop.crossDomainRedirect, false);

      const plain = await inspectPage(`${base}/plain`);
      assert.equal(plain.reached, true);
      assert.equal(plain.cardField, false);

      const redirected = await inspectPage(`${base}/redirect`);
      assert.equal(redirected.reached, true);
      assert.equal(redirected.redirects.length, 1);
      assert.equal(redirected.crossDomainRedirect, false);
    },
  );
});

test('inspectPage reports a closed port as not reached', async () => {
  const facts = await inspectPage('http://127.0.0.1:1/');
  assert.equal(facts.reached, false);
});

// ---------------------------------------------------------------------------
// Registration age when RDAP has nothing (.ma).
// ---------------------------------------------------------------------------

import { parseWhoisCreationDate } from '../domain-age.ts';

test('a .ma WHOIS response yields the real creation date', () => {
  const whois = `Domain Name: bricoma.ma
Updated Date: 2026-03-23T00:00:57Z
Creation Date: 2012-02-21T00:00:00Z
Registry Expiry Date: 2027-02-21T00:00:00Z
Registrar: ITISSALAT AL-MAGHRIB`;
  assert.equal(parseWhoisCreationDate(whois), '2012-02-21T00:00:00.000Z');
});

test('other spellings of the registration date are read too', () => {
  assert.equal(parseWhoisCreationDate('created: 2019-04-02'), '2019-04-02T00:00:00.000Z');
  assert.equal(parseWhoisCreationDate('Registered on: 2001-01-01T00:00:00Z'), '2001-01-01T00:00:00.000Z');
});

test('a WHOIS answer without a usable date stays unknown', () => {
  assert.equal(parseWhoisCreationDate('No match for "nope.ma".'), null);
  assert.equal(parseWhoisCreationDate('Creation Date: not-a-date'), null);
  assert.equal(parseWhoisCreationDate(''), null);
});
