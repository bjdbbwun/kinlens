// ---------------------------------------------------------------------------
// Arabic explanations, from the codes the scanner already returns.
//
// Standard Arabic, three lines per finding: what is wrong, why it matters to
// the owner, and the one thing to do first. Every line restates a measured
// fact; nothing here invents a reason the scanner did not find.
//
// This is the layer that was first written in Darija, moved to فصحى so an
// Arabic reader gets the explanation under the Arabic language setting. The
// structure is unchanged: a single function, a template path, and room for a
// model behind the same signature.
// ---------------------------------------------------------------------------

export interface ArabicSignal {
  code: string;
  severity: 'high' | 'medium' | 'low' | 'info';
  params?: Record<string, string | number>;
}

type Verdict = 'safe' | 'suspicious' | 'dangerous' | 'unknown';

interface Finding {
  what: string;
  why: string;
  todo: string;
}

const FINDINGS: Record<string, Finding> = {
  LISTED_BLOCKLIST: {
    what: 'هذا العنوان مدرج في قائمة عامة للمواقع الخطرة المعروفة ({source}).',
    why: 'قد يسرق كلمة المرور أو معلومات بطاقتك البنكية.',
    todo: 'لا تفتحه، ولا تدخل فيه أي معلومة شخصية.',
  },
  BRAND_IMPERSONATION: {
    what: 'هذا الموقع يدّعي أنه {brand}، وهو ليس ملكًا لهم.',
    why: 'هذه طريقة معروفة للاستيلاء على كلمة المرور أو الأموال.',
    todo: 'ادخل إلى موقع {brand} الرسمي من محرك البحث أو من تطبيقهم، لا من هذا الرابط.',
  },
  CONTENT_BRAND_TITLE: {
    what: 'الصفحة تكتب في عنوانها أنها {brand}، والموقع ليس ملكًا لهم.',
    why: 'غالبًا يقلّدون العلامة لخداع من يدخل إليها.',
    todo: 'لا تدخل فيها معلوماتك، وادخل إلى موقع {brand} الرسمي.',
  },
  CONTENT_SCAM_PHRASES: {
    what: 'الصفحة تستعمل عبارات نصب ({phrase}).',
    why: 'هذه العبارات تُستعمل في المواقع التي تعد بشيء مجاني مقابل معلوماتك.',
    todo: 'لا تدخل فيها أي معلومة شخصية ولا مالًا.',
  },
  CONTENT_URGENCY_DEMAND: {
    what: 'الصفحة تخيفك وتطلب منك الرد بسرعة.',
    why: 'الاستعجال طريقة لجعلك تتصرف قبل أن تفكر.',
    todo: 'توقف، ولا تدخل أي معلومة قبل أن تتأكد من الموقع.',
  },
  CONTENT_HIDDEN_EMBED: {
    what: 'توجد نافذة أو استمارة مخفية في الصفحة.',
    why: 'يُستعمل ذلك لإرسال ما تكتبه إلى جهة أخرى دون أن ترى.',
    todo: 'لا تكتب فيها كلمة المرور ولا معلومات البطاقة.',
  },
  CONTENT_FREE_HOST_CREDENTIALS: {
    what: 'الموقع على استضافة مجانية، ويطلب منك كلمة المرور.',
    why: 'الشركات الحقيقية لا تطلب كلمة المرور من استضافة مجانية.',
    todo: 'لا تدخل كلمة المرور، وتأكد من الموقع الرسمي.',
  },
  CONTENT_FREE_HOST: {
    what: 'هذا الموقع على استضافة مجانية ({host}).',
    why: 'هذا وحده ليس مشكلة، فكثير من المشاريع الصغيرة تبدأ به.',
    todo: 'كن حذرًا إن طلب منك مالًا أو معلومات شخصية.',
  },
  CONTENT_OFFSITE_PAYMENT: {
    what: 'يطلبون منك الدفع إلى حساب شخصي، لا إلى متجر عادي.',
    why: 'الدفع إلى حساب شخصي بلا حماية، ويصعب استرجاع مالك.',
    todo: 'ادفع فقط في متجر فيه دفع عادي، أو توقف.',
  },
  PAGE_CROSS_ORIGIN_FORM: {
    what: 'الصفحة ترسل ما تكتبه إلى موقع آخر باسم مختلف.',
    why: 'أي أن معلوماتك تذهب إلى جهة لا تعرفها.',
    todo: 'لا تدخل فيها كلمة المرور ولا معلومات شخصية.',
  },
  CROSS_DOMAIN_REDIRECT: {
    what: 'الموقع ينقلك إلى موقع آخر باسم مختلف ({count} تحويلات).',
    why: 'التحويل إلى اسم آخر يُستعمل غالبًا لإخفاء الموقع الحقيقي.',
    todo: 'راقب الأسماء في الرابط قبل أن تكتب أي شيء.',
  },
  MANY_REDIRECTS: {
    what: 'الموقع يمر عبر تحويلات كثيرة ({count}).',
    why: 'التحويلات الكثيرة تخفي إلى أين تنتهي.',
    todo: 'لا تكتب معلوماتك حتى ترى الأسماء كلها.',
  },
  PAGE_CARD_FIELD: {
    what: 'الصفحة تطلب معلومات البطاقة البنكية.',
    why: 'إذا لم يكن الموقع متجرًا معروفًا، فهذه علامة خطر.',
    todo: 'لا تدخل معلومات البطاقة إلا إذا كنت متأكدًا من المتجر.',
  },
  PAGE_PASSWORD_FIELD: {
    what: 'الصفحة تطلب كلمة المرور.',
    why: 'هذا وحده عادي، لكن تأكد أن الموقع هو الذي تتوقعه.',
    todo: 'ادخل فقط إذا كنت واثقًا من الموقع.',
  },
  NO_HTTPS: {
    what: 'هذا الموقع لا يستعمل الحماية (HTTPS).',
    why: 'أي شخص على نفس الشبكة يمكنه رؤية ما تكتبه.',
    todo: 'لا تدخل فيه كلمة المرور ولا معلومات البطاقة.',
  },
  DNS_NO_RECORD: {
    what: 'اسم هذا الموقع غير موجود.',
    why: 'أي أن الموقع لم يعد قائمًا، أو أن الاسم مكتوب خطأ.',
    todo: 'تحقق من الاسم، ولا تحاول إدخال معلوماتك.',
  },
  PAGE_UNREACHABLE: {
    what: 'لم نتمكن من فتح هذا الموقع.',
    why: 'هذا لا يعني أنه سليم، بل إننا لم نتحقق منه.',
    todo: 'أعد المحاولة لاحقًا، أو اسأل صاحب الموقع.',
  },
  DOMAIN_AGE_NEW: {
    what: 'سُجّل هذا النطاق قبل {days} يومًا.',
    why: 'المواقع الحديثة جدًا تكون غالبًا مواقع نصب.',
    todo: 'انتظر قليلًا، وتحقق من الاسم قبل أن تشتري أو تدخل معلوماتك.',
  },
  DOMAIN_AGE_YOUNG: {
    what: 'سُجّل هذا النطاق قبل {days} يومًا، أي أنه حديث.',
    why: 'المواقع الحديثة تحتاج وقتًا لتظهر مصداقيتها.',
    todo: 'لا تدخل مالًا ولا معلومات شخصية قبل أن تتأكد.',
  },
  DOMAIN_AGE_UNKNOWN: {
    what: 'لم نتمكن من معرفة عمر النطاق.',
    why: 'هذه معلومة ناقصة، وليست مشكلة بحد ذاتها.',
    todo: 'لا شيء محدد تفعله، فقط كن حذرًا.',
  },
  URL_INVALID: {
    what: 'هذا ليس رابطًا صحيحًا.',
    why: 'قد يكون الاسم مكتوبًا خطأ أو ناقصًا.',
    todo: 'أعد كتابة الرابط كاملًا، مثل example.com.',
  },
};

const CLEAN: Finding = {
  what: 'لم نجد أي مشكلة في هذا الموقع.',
  why: 'فحصنا الحماية (HTTPS)، وقائمة المواقع الخطرة، وعمر النطاق، والصفحة نفسها.',
  todo: 'ابق حذرًا: حتى إن كان كل شيء سليمًا، هذا ليس ضمانًا مطلقًا.',
};

const NOTHING_VERIFIED: Finding = {
  what: 'لم نتمكن من التحقق من هذا الموقع الآن.',
  why: 'أي أننا لا نملك معلومة كافية لنقول إنه سليم أو غير سليم.',
  todo: 'أعد المحاولة لاحقًا، أو تحقق من الموقع بنفسك.',
};

const SEVERITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, info: 3 };

function fill(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in params ? String(params[key]) : match));
}

/**
 * The Arabic explanation for one scan: what is wrong, why it matters, what to
 * do first. Never more than three lines, never a line for a code the scanner
 * did not emit.
 */
export function explainInArabic(verdict: Verdict, signals: ArabicSignal[] | undefined, limit = 3): string[] {
  const list = Array.isArray(signals) ? signals : [];
  const problems = list
    .filter((signal) => signal.code !== 'NO_SIGNALS' && FINDINGS[signal.code])
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 4) - (SEVERITY_ORDER[b.severity] ?? 4));

  if (verdict === 'unknown' && problems.length === 0) {
    return [NOTHING_VERIFIED.what, NOTHING_VERIFIED.why, NOTHING_VERIFIED.todo].slice(0, limit);
  }

  // Safe means the checks ran and found nothing. Informational notes stay in
  // the footnote the UI already shows.
  if (problems.length === 0 || verdict === 'safe') {
    return [CLEAN.what, CLEAN.why, CLEAN.todo].slice(0, limit);
  }

  const top = problems[0];
  const finding = FINDINGS[top.code];
  return [
    fill(finding.what, top.params),
    fill(finding.why, top.params),
    fill(finding.todo, top.params),
  ].slice(0, limit);
}

/** The codes this layer can explain. Used by the tests to keep it complete. */
export const ARABIC_EXPLANATION_CODES = Object.keys(FINDINGS);
