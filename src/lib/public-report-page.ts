// ---------------------------------------------------------------------------
// The public page for one reported value.
//
// This is the only page on the site that exists to be found by a search engine:
// people type a phone number into Google before they answer it, and a page that
// says what strangers reported is the free distribution this product has.
//
// Two rules hold the wording:
//   1. It reports what people said. "12 people reported this" is a fact about
//      the reports. "This number is a scam" is a verdict, and the page never
//      gives one: no accusation, no score, no red.
//   2. It is real HTML with a title and a description, rendered on the server,
//      because a page that needs JavaScript to say anything is a page Google
//      reads as empty.
// ---------------------------------------------------------------------------

export interface ReportSummary {
  count: number;
  firstAt: string | null;
  lastAt: string | null;
  reasons: Record<string, number>;
}

const KIND_LABEL: Record<string, string> = {
  phone: 'رقم هاتف',
  account: 'حساب بنكي',
  link: 'رابط',
};

// "بلّغ عن هذا الرقم", not "بلّغ على هذا رقم هاتف": the label is a phrase, so it
// is written per kind rather than glued together from a template.
const REPORT_CTA: Record<string, string> = {
  phone: 'بلّغ عن هذا الرقم',
  account: 'بلّغ عن هذا الحساب',
  link: 'بلّغ عن هذا الرابط',
};

const REASON_LABEL: Record<string, string> = {
  asked_money: 'طلب مالاً',
  fake_seller: 'بائع وهمي',
  fake_buyer: 'مشترٍ وهمي',
  fake_job: 'عرض عمل وهمي',
  family_emergency: 'قصة عائلة طارئة',
  other: 'سبب آخر',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function arabicDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-MA', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

/** The page, as one string. Nothing here is decided by the caller. */
export function renderReportPage(input: {
  value: string;
  display: string;
  kind: string;
  summary: ReportSummary;
  origin: string;
  /**
   * Whether this page may be indexed. Off by default: a report count attached
   * to a phone number or an account is a claim about an identifiable person,
   * and publishing it to search engines is a legal question (defamation, and
   * personal data under law 09-08) that is not settled. When false the page
   * carries noindex, no social tags and no canonical, and the sitemap leaves it
   * out.
   */
  indexable?: boolean;
}): string {
  const { value, display, kind, summary, origin, indexable = false } = input;
  const count = Math.max(0, Number(summary.count) || 0);
  const shown = escapeHtml(display);
  const kindLabel = KIND_LABEL[kind] ?? KIND_LABEL.link;
  const canonical = `${origin}/r/${encodeURIComponent(value)}`;
  const robots = indexable ? 'index,follow' : 'noindex,nofollow';
  const last = arabicDate(summary.lastAt);

  const title =
    count > 0 ? `${count} بلاغاً عن ${display} | سوسبري` : `${display}: لا بلاغات بعد | سوسبري`;
  const description =
    count > 0
      ? `${count} شخصاً أبلغوا عن هذا ${kindLabel} في قاعدة سوسبري. آخر بلاغ بتاريخ ${last}. البلاغات إشارات من أشخاص وليست حكماً على أحد.`
      : `لا يوجد أي بلاغ عن هذا ${kindLabel} في قاعدة سوسبري حتى الآن.`;

  const social = indexable
    ? `<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">`
    : '';

  const banner =
    count >= 3
      ? `<div class="banner">ثلاثة أشخاص أبلغوا عن هذه القيمة على الأقل. هذا ما قاله الناس، وليس حكماً عليها.</div>`
      : '';

  const reasons = Object.entries(summary.reasons ?? {})
    .filter(([, n]) => Number(n) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(
      ([reason, n]) =>
        `<li><span>${escapeHtml(REASON_LABEL[reason] ?? reason)}</span><b>${Number(n)}</b></li>`,
    )
    .join('');

  const body =
    count > 0
      ? `<p class="count"><b>${count}</b> ${count === 1 ? 'بلاغ' : 'بلاغاً'}</p>
         <p class="meta">آخر بلاغ: ${escapeHtml(last)}</p>
         ${reasons ? `<h2>ما قاله المبلّغون</h2><ul class="reasons">${reasons}</ul>` : ''}`
      : `<p class="count empty">لا يوجد أي بلاغ بعد</p>
         <p class="meta">إذا وقعت في شيء، أبلغ عنه من التطبيق حتى يعرفه من يأتي بعدك.</p>`;

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="robots" content="${robots}">
${social}
<style>
:root{--navy:#101C2C;--ivory:#F6F7F4;--text:#101C2C;--muted:#687383;--line:#E2E5E0;--amber:#DDAA45}
*{box-sizing:border-box}
body{margin:0;background:var(--ivory);color:var(--text);font-family:"IBM Plex Sans Arabic",system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.8}
header{background:var(--navy);color:var(--ivory);padding:18px 20px}
header a{color:var(--ivory);text-decoration:none;font-size:20px;letter-spacing:.02em}
main{max-width:640px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:22px;font-weight:600;margin:0 0 6px;word-break:break-word}
h2{font-size:14px;font-weight:600;margin:26px 0 8px;color:var(--muted)}
.kind{display:inline-block;font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:2px 10px;margin-bottom:18px}
.count{font-size:28px;margin:18px 0 4px}
.count b{font-size:38px}
.count.empty{font-size:18px;color:var(--muted)}
.meta{color:var(--muted);font-size:13px;margin:0}
.banner{border:1px solid var(--amber);background:#FBF3E1;color:#6B4E12;border-radius:12px;padding:12px 14px;font-size:14px;margin:18px 0}
.reasons{list-style:none;padding:0;margin:0;border-top:1px solid var(--line)}
.reasons li{display:flex;justify-content:space-between;border-bottom:1px solid var(--line);padding:10px 0;font-size:14px}
.reasons b{font-weight:600}
.note{margin-top:26px;border:1px solid var(--line);border-radius:12px;padding:14px;font-size:13px;color:var(--muted);background:#fff}
.cta{display:inline-block;margin-top:22px;background:var(--navy);color:var(--ivory);text-decoration:none;padding:12px 20px;border-radius:12px;font-size:14px}
.cta.secondary{background:transparent;color:var(--navy);border:1px solid var(--line);margin-inline-start:8px}
footer{max-width:640px;margin:0 auto;padding:0 20px 40px;color:var(--muted);font-size:12px}
</style>
</head>
<body>
<header><a href="${escapeHtml(origin)}">Sussbury</a></header>
<main>
<span class="kind">${escapeHtml(kindLabel)}</span>
<h1><bdi dir="ltr">${shown}</bdi></h1>
${body}
${banner}
<div class="note">سوسبري لا تحكم على أحد. ما تراه هنا هو ما قاله أشخاص، وليس دليلاً. لا تدفع ولا تعطِ أي كود قبل أن تتحقق بنفسك من الرقم أو الموقع الذي تعرفه.</div>
<a class="cta" href="${escapeHtml(`${origin}/?report=${encodeURIComponent(value)}`)}">${escapeHtml(REPORT_CTA[kind] ?? REPORT_CTA.link)}</a>
<a class="cta secondary" href="${escapeHtml(origin)}">افحص رابطاً أو رقماً</a>
</main>
<footer>سوسبري · قاعدة بلاغات عامة · تُحدَّث مع كل بلاغ جديد</footer>
</body>
</html>`;
}
