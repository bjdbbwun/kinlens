import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { MOROCCAN_BRANDS, isOfficialDomain, moroccanBrandInHost, moroccanBrandInTitle } from '../moroccan-brands.ts';
import {
  brandInTitle,
  decideVerdict,
  detectCardField,
  detectCrossOriginForm,
  detectHiddenEmbed,
  detectOffsitePayment,
  detectPasswordField,
  detectScamPhrases,
  detectUrgencyDemand,
  inspectPage,
  isFreeHost,
  pageText,
  pageTitle,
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
  // google.co.ma is one of Google's own country domains, so it is not an
  // imitation; the lookalike beside it still is.
  assert.equal(typosquatBrand('google.co.ma'), null);
  assert.equal(typosquatBrand('google-login.co.ma'), 'google');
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
      const shop = await inspectPage(`${base}/shop`, { allowPrivateHosts: true });
      assert.equal(shop.reached, true);
      assert.equal(shop.cardField, true);
      assert.equal(shop.crossDomainRedirect, false);

      const plain = await inspectPage(`${base}/plain`, { allowPrivateHosts: true });
      assert.equal(plain.reached, true);
      assert.equal(plain.cardField, false);

      const redirected = await inspectPage(`${base}/redirect`, { allowPrivateHosts: true });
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

// ---------------------------------------------------------------------------
// Content signals: what the page says.
// ---------------------------------------------------------------------------

test('page text and title come out of real markup, without scripts or styles', () => {
  const html = `<html><head><title> Rar Share  - Upload </title>
    <style>.a{color:red}</style><script>var scam = "free codes";</script></head>
    <body><h1>Upload files</h1><p>Store and manage your files.</p></body></html>`;
  assert.equal(pageTitle(html), 'rar share - upload');
  const text = pageText(html);
  assert.ok(text.includes('upload files'));
  assert.ok(!text.includes('free codes'), 'script content is not page text');
  assert.ok(!text.includes('color:red'), 'style content is not page text');
});

test('scam phrasing is caught, and ordinary shop wording is not', () => {
  assert.deepEqual(detectScamPhrases('get free robux codes instantly'), ['free codes']);
  assert.deepEqual(detectScamPhrases('unlimited coins generator, free download'), ['generator or hack tool', 'unlimited credits']);
  assert.deepEqual(detectScamPhrases('life hacks for the kitchen'), []);
  assert.deepEqual(detectScamPhrases('join our hackathon next weekend'), []);
  assert.deepEqual(detectScamPhrases('free delivery on orders over 300 dh'), []);
  assert.deepEqual(detectScamPhrases('bricolage et jardinage a casablanca'), []);
});

test('a brand in the title on another domain is flagged; the brand own site is not', () => {
  assert.equal(brandInTitle('paypal - confirm your account', 'login-check.top'), 'paypal');
  assert.equal(brandInTitle('netflix login', 'watch-now.example'), 'netflix');
  assert.equal(brandInTitle('paypal - log in to your account', 'paypal.com'), null);
  assert.equal(brandInTitle('hotel atlas marrakech', 'hotelatlas.ma'), null);
  assert.equal(brandInTitle('', 'anything.example'), null);
});

test('urgency only counts with a deadline, an action and something at stake', () => {
  assert.equal(detectUrgencyDemand('your account will be suspended within 24 hours, verify now'), true);
  assert.equal(detectUrgencyDemand('order within 2 days for delivery'), false);
  assert.equal(detectUrgencyDemand('your account will be suspended'), false);
  assert.equal(detectUrgencyDemand('verify your email within 24 hours'), false);
});

test('a hidden iframe or a hidden password form is found; ordinary markup is not', () => {
  assert.equal(detectHiddenEmbed('<iframe src="https://evil.example" style="display:none"></iframe>'), true);
  assert.equal(
    detectHiddenEmbed('<form action="https://evil.example/p" style="position:absolute;left:-9999px"><input type="password" name="p"></form>'),
    true,
  );
  assert.equal(detectHiddenEmbed('<iframe src="https://maps.example" width="600" height="400"></iframe>'), false);
  assert.equal(detectHiddenEmbed('<form action="/contact" method="post"></form>'), false);
  // The Google Tag Manager noscript frame, which four of the thirty-two clean
  // sites carry, is hidden by design.
  assert.equal(
    detectHiddenEmbed('<iframe src="https://www.googletagmanager.com/ns.html?id=GTM-X" height="0" width="0" style="display:none;visibility:hidden"></iframe>'),
    false,
  );
  // A hidden newsletter form is not a finding; a hidden password form is.
  assert.equal(detectHiddenEmbed('<form style="display:none" action="/news"><input type="email" name="e"></form>'), false);
});

test('a personal payment endpoint is noticed, a normal checkout is not', () => {
  assert.equal(detectOffsitePayment('<a href="https://paypal.me/someone">Pay deposit</a>'), true);
  assert.equal(detectOffsitePayment('<a href="https://shop.example/checkout">Pay</a>'), false);
});

test('free hosting is context, and only on the free host itself', () => {
  assert.equal(isFreeHost('0002985647.weebly.com'), true);
  assert.equal(isFreeHost('weebly.com'), true);
  assert.equal(isFreeHost('weebly-clone.example'), false);
  assert.equal(isFreeHost('tazashop.ma'), false);
});

test('one content signal cannot reach dangerous, three agreeing can', () => {
  const scam: Signal = { code: 'CONTENT_SCAM_PHRASES', severity: 'medium' };
  const brand: Signal = { code: 'CONTENT_BRAND_TITLE', severity: 'medium' };
  const urgency: Signal = { code: 'CONTENT_URGENCY_DEMAND', severity: 'medium' };

  assert.equal(decideVerdict([scam], true, []).verdict, 'safe');
  assert.equal(decideVerdict([scam, brand], true, []).verdict, 'suspicious');
  assert.equal(decideVerdict([scam, brand, urgency], true, []).verdict, 'dangerous');
});

test('a hidden embed alone is suspicious, not dangerous', () => {
  assert.equal(decideVerdict([{ code: 'CONTENT_HIDDEN_EMBED', severity: 'high' }], true, []).verdict, 'suspicious');
});

test('content agreement cannot make an unopened page dangerous', () => {
  const signals: Signal[] = [
    { code: 'CONTENT_SCAM_PHRASES', severity: 'medium' },
    { code: 'CONTENT_BRAND_TITLE', severity: 'medium' },
    { code: 'CONTENT_URGENCY_DEMAND', severity: 'medium' },
    { code: 'PAGE_UNREACHABLE', severity: 'info' },
  ];
  assert.equal(decideVerdict(signals, false, []).verdict, 'suspicious');
  assert.equal(decideVerdict(signals, true, []).verdict, 'dangerous');
});

test('a free-hosted page with a password field is suspicious, not dangerous', () => {
  const signals: Signal[] = [
    { code: 'CONTENT_FREE_HOST', severity: 'low' },
    { code: 'PAGE_PASSWORD_FIELD', severity: 'low' },
    { code: 'CONTENT_FREE_HOST_CREDENTIALS', severity: 'high' },
  ];
  assert.equal(decideVerdict(signals, true, []).verdict, 'suspicious');
});

// ---------------------------------------------------------------------------
// Moroccan brands: the real domain stays clean, a fake page naming the brand
// on someone else's domain fires.
// ---------------------------------------------------------------------------

test('the Moroccan list is well formed: every brand has aliases, domains and a confidence', () => {
  assert.equal(MOROCCAN_BRANDS.length, 22);
  for (const brand of MOROCCAN_BRANDS) {
    assert.ok(brand.aliases.length > 0, `${brand.id} has aliases`);
    assert.ok(brand.officialDomains.length > 0, `${brand.id} has domains`);
    assert.ok(['own-page', 'domain-answered', 'dns-only'].includes(brand.confidence), `${brand.id} confidence`);
  }
});

test('a brand on its own domain, including subdomains and the redirect case, never fires', () => {
  assert.equal(moroccanBrandInTitle('attijariwafa bank - espace client', 'attijariwafabank.com'), null);
  assert.equal(moroccanBrandInTitle('attijarinet', 'attijarinet.attijariwafa.com'), null);
  assert.equal(moroccanBrandInTitle('banque populaire - accueil', 'bcp.ma'), null);
  assert.equal(moroccanBrandInTitle('banque centrale populaire', 'www.groupecp.com'), null);
  assert.equal(moroccanBrandInTitle('cih bank', 'cihbank.ma'), null);
  assert.equal(moroccanBrandInTitle('glovo - livraison', 'glovoapp.com'), null);
  assert.equal(moroccanBrandInTitle('maroc telecom', 'iam.ma'), null);
});

test('a page naming a Moroccan brand on a foreign domain fires', () => {
  assert.equal(moroccanBrandInTitle('attijariwafa bank - connexion securisee', 'attijari-secure.top')?.id, 'attijariwafa');
  assert.equal(moroccanBrandInTitle('cih bank | verification', 'cih-bank.verify-login.com')?.id, 'cih');
  assert.equal(moroccanBrandInTitle('banque populaire - mise a jour', 'bp-secure.xyz')?.id, 'bcp');
  assert.equal(moroccanBrandInTitle('glovo refund', 'glovo.com-refund.info')?.id, 'glovo');
  assert.equal(moroccanBrandInTitle('wafacash', 'wafacash-service.info')?.id, 'wafacash');
});

test('a multi-word alias needs every word, and a generic word alone is not a brand', () => {
  assert.equal(moroccanBrandInTitle('orange maroc - recharge', 'orange-maroc.top')?.id, 'orange');
  assert.equal(moroccanBrandInTitle('couleurs orange et bleu', 'hotel-atlas.ma'), null);
  assert.equal(moroccanBrandInTitle('poste de direction', 'cabinet-laraki.com'), null);
  assert.equal(moroccanBrandInTitle('hotel atlas marrakech', 'hotelatlas.ma'), null);
});

test('official domains are matched exactly or as subdomains, never as lookalikes', () => {
  assert.equal(isOfficialDomain('cihbank.ma', ['cihbank.ma']), true);
  assert.equal(isOfficialDomain('www.cihbank.ma', ['cihbank.ma']), true);
  assert.equal(isOfficialDomain('cihbank.ma.evil.top', ['cihbank.ma']), false);
  assert.equal(isOfficialDomain('notcihbank.ma', ['cihbank.ma']), false);
});

test('a Moroccan brand carried by the domain itself fires, even with no page title', () => {
  assert.equal(moroccanBrandInHost('attijariwafabank.cn')?.id, 'attijariwafa');
  assert.equal(moroccanBrandInHost('secure-cih-login.top')?.id, 'cih');
  assert.equal(moroccanBrandInHost('glovo.com-refund.info')?.id, 'glovo');
  assert.equal(moroccanBrandInHost('banque-populaire-v2.xyz')?.id, 'bcp');
});

test('the brand own domains never fire on the host check either', () => {
  assert.equal(moroccanBrandInHost('cihbank.ma'), null);
  assert.equal(moroccanBrandInHost('www.attijariwafabank.com'), null);
  assert.equal(moroccanBrandInHost('attijarinet.attijariwafa.com'), null);
  assert.equal(moroccanBrandInHost('groupecp.com'), null);
  assert.equal(moroccanBrandInHost('hotelatlas.ma'), null);
});
