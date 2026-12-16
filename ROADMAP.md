# Roadmap: from a link scanner to a protection system

A scanner answers one question when it is asked. A protection system answers it
before the user has to ask, in the channel where the scam actually arrives, and
can say how well it does. The gap between the two is what this document plans.

Ordering rule: each stage has to make the product measurably better on its own,
without the next stage landing. Nothing here requires rebuilding the twelve
tabs, and several stages are deliberately small.

## What exists today

- URL scanning: blocklist feeds plus domain age, redirect, TLS and page
  checks, merged into a verdict, with
  the evidence stored and an incident opened for flagged scans.
- Local heuristics: free TLDs, brand typosquatting, URL shape, `@` masking.
- Real domain registration age through RDAP, cached, with "unknown" reported
  honestly when the registry is unreachable.
- Family data model: profiles, guardian links, alerts, blocked senders.
- Enterprise API keys with per-key rate limits, hashed at rest. Server-side
  only now: the app has no enterprise surface.

## Stage 1 - Layer the signals (2 weeks)

Goal: one verdict built from several independent signals instead of two.

1. **Redirect chain.** Follow the URL server-side (HEAD, max 5 hops, 3 s per
   hop) and record every hop and the final host. Score cross-domain hops and
   hops that end on a different registrable domain than the link text.
2. **Page content check.** Fetch the final page (capped size, no JS execution)
   and look for the signals that actually predict credential theft: a password
   field, a card field, a form posting to a third-party origin, a brand name in
   the title that does not match the domain.
3. **TLS and hosting facts.** Certificate issuer and age, ASN and hosting
   country, and whether the host resolves to shared free hosting.
4. **A transparent score.** Each signal contributes a documented weight with
   the reason attached, so the UI can show why a link scored what it scored.

Exit criterion: for a set of 50 known-bad and 50 known-good URLs, the layered
verdict beats Safe Browsing plus Gemini alone on recall without raising false
positives.

## Stage 2 - Catch lookalikes before they are used (2 weeks)

Goal: detect the domain that will be used tomorrow, not only the one that is
already listed.

1. **Typosquat generation.** For a protected brand list, generate the usual
   mutations (omission, transposition, homoglyph, hyphenation, TLD swap) and
   check which registered domains exist.
2. **Certificate transparency.** Query CT logs for certificates issued for
   those mutations. A certificate issued in the last 14 days for a lookalike of
   a protected brand is a strong, early signal.
3. **Freshness-weighted feeds.** Pull OpenPhish and URLhaus on a schedule,
   cache them locally with a short TTL, and match on registrable domain rather
   than full URL.

Exit criterion: the app can warn about a lookalike domain before any user
reports it, with the certificate as evidence.

## Stage 3 - Meet the user where the scam arrives (3 weeks)

Goal: stop requiring the user to open the app.

1. **Share target.** Register the app as a share target on mobile so a link can
   be sent from WhatsApp or SMS and comes back with a verdict in one step.
2. **Browser extension.** One button, the same verdict, plus an interstitial on
   navigation to a domain already scored dangerous.
3. **A reporting number.** A number the user can forward a suspicious SMS to,
   answered with the same verdict. This is the highest-value channel for the
   parents this product is aimed at, and the cheapest to operate.

Exit criterion: at least one path where the user never has to think about
opening the app.

## Stage 4 - Make it a family product (3 weeks)

Goal: the guardian hears about the dangerous link, not the senior.

1. **Alert routing.** `family_alerts` already exists; wire a real delivery path
   (push or email) with quiet hours and one digest instead of a stream.
2. **Guardian review.** A guardian can see the flagged link, the evidence and
   the action taken, and mark it handled.
3. **Blocked senders.** `blocked_senders` exists in the schema and has no UI.
   Surface it, with the alert that follows when a blocked sender reappears.

Exit criterion: a dangerous scan reaches the guardian within a minute, with
enough context to act.

## Stage 5 - Prove it works (ongoing, starts in stage 1)

Goal: publish detection and false-positive rates instead of claiming them.

1. **A labelled dataset.** Assemble benign URLs from a stable source (top
   sites, plus the user's own history with consent) and malicious ones from
   PhishTank, URLhaus and OpenPhish, frozen per evaluation run.
2. **An evaluation harness.** `npm run eval` scores the pipeline against that
   set and writes precision, recall and the confusion matrix per signal, so a
   weight change is a measured decision.
3. **A regression gate.** Fail the build when recall drops more than two points
   or false positives rise more than one.

Exit criterion: every scoring change ships with numbers.

## Deliberately not planned

- More top-level tabs. The product needs fewer surfaces with real data, not
  more.
- Publishing detection numbers before the harness exists.
- Any signal that cannot be explained to the user in one sentence. A verdict
  the user cannot understand is a verdict they will not trust.

## Sequencing summary

| Stage | Work | Why now |
| --- | --- | --- |
| 1 | Redirects, page content, TLS, transparent score | Turns two signals into a defensible verdict |
| 2 | Typosquat plus certificate transparency, threat feeds | Detects campaigns before they are reported |
| 3 | Share target, extension, reporting number | Removes the "open the app" step |
| 4 | Guardian alerting and blocked senders | Delivers the family promise |
| 5 | Labelled evaluation harness | Makes every later change measurable |
