// ---------------------------------------------------------------------------
// Darija explanations, from the codes the scanner already returns.
//
// Moroccan Darija in Arabic script, not MSA and not French: short sentences an
// owner would say out loud. Every line restates a measured fact. Nothing here
// invents a reason the scanner did not find.
//
// Three parts per finding: what is wrong, why it matters to the owner, and the
// one thing to do first. At most three lines leave this file.
// ---------------------------------------------------------------------------

export interface DarijaSignal {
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
    what: 'هاد الموقع موجود ف لائحة ديال المواقع اللي معروفين بالخطر ({source}).',
    why: 'يعني كيقدر يسرق منك كلمة السر ولا معلومات البطاقة.',
    todo: 'ما تدخلش ليه، وما تعطيش فيه شي معلومة شخصية.',
  },
  BRAND_IMPERSONATION: {
    what: 'هاد الموقع كيدّعي بلي هو {brand}، وهو ماشي ديالهم.',
    why: 'هادي طريقة معروفة باش ياخدو منك كلمة السر ولا الفلوس.',
    todo: 'دخل لموقع {brand} الرسمي من Google ولا من التطبيق ديالهم، ماشي من هاد الرابط.',
  },
  CONTENT_BRAND_TITLE: {
    what: 'الصفحة كتبين ف العنوان بلي هي {brand}، والموقع ماشي ديالهم.',
    why: 'غالبا كيقلدو العلامة باش يخدعو الناس اللي كيدخلو.',
    todo: 'ما تدخلش فيها معلوماتك، ودخل لموقع {brand} الرسمي.',
  },
  CONTENT_SCAM_PHRASES: {
    what: 'الصفحة كتستعمل كلمات ديال النصب ({phrase}).',
    why: 'هاد الكلمات كتستعمل ف المواقع اللي كتوعد بشي حاجة مجانية باش تاخد منك معلومات.',
    todo: 'ما تعطيش فيها معلومات شخصية ولا فلوس.',
  },
  CONTENT_URGENCY_DEMAND: {
    what: 'الصفحة كتخوفك وكتقول ليك جاوب دغيا.',
    why: 'الاستعجال طريقة باش يخليوك ما تفكرش قبل ما تكتب معلوماتك.',
    todo: 'توقف، وما تعطيش شي معلومة قبل ما تتأكد من الموقع.',
  },
  CONTENT_HIDDEN_EMBED: {
    what: 'كاين شي إطار ولا فورمولير مخفي ف الصفحة.',
    why: 'هادشي كيتستعمل باش يتصيفط اللي كتكتب لشي حد آخر بلا ما تشوف.',
    todo: 'ما تكتبش فيها كلمة السر ولا معلومات البطاقة.',
  },
  CONTENT_FREE_HOST_CREDENTIALS: {
    what: 'الموقع على استضافة مجانية، وكيطلب منك كلمة السر.',
    why: 'الشركات الحقيقية ما كتطلبش كلمة السر من استضافة مجانية.',
    todo: 'ما تدخلش كلمة السر، وتحقق من الموقع الرسمي.',
  },
  CONTENT_FREE_HOST: {
    what: 'هاد الموقع على استضافة مجانية ({host}).',
    why: 'بوحدها ماشي مشكل، بزاف ديال المشاريع الصغيرة كتبدا هكا.',
    todo: 'بقى حذر إلا طلب منك فلوس ولا معلومات شخصية.',
  },
  CONTENT_OFFSITE_PAYMENT: {
    what: 'كيطلبو منك تخلص ف حساب شخصي ماشي ف متجر عادي.',
    why: 'الخلاص لحساب شخصي ما فيهش حماية، وصعيب ترجع فلوسك.',
    todo: 'خلص غير ف متجر فيه خلاص عادي، ولا توقف.',
  },
  PAGE_CROSS_ORIGIN_FORM: {
    what: 'الصفحة كتصيفط اللي كتكتب لموقع آخر بسمية مختلفة.',
    why: 'يعني المعلومات اللي كتدخل كتمشي لشي حد ما عارفينوش.',
    todo: 'ما تعطيش فيها كلمة السر ولا معلومات شخصية.',
  },
  CROSS_DOMAIN_REDIRECT: {
    what: 'الموقع كيوجهك لموقع آخر بسمية مختلفة ({count} تحويلات).',
    why: 'التحويل لسمية أخرى غالبا كيتستعمل باش يتخبى الموقع الحقيقي.',
    todo: 'شوف السميات ف الرابط قبل ما تكتب شي حاجة.',
  },
  MANY_REDIRECTS: {
    what: 'الموقع كيدوز من بزاف ديال التحويلات ({count}).',
    why: 'التحويلات بزاف كتخبي فين غادي تمشي ف الآخر.',
    todo: 'ما تكتبش معلوماتك حتى تشوف السميات كلها.',
  },
  PAGE_CARD_FIELD: {
    what: 'الصفحة كتطلب معلومات البطاقة البنكية.',
    why: 'إلا كان الموقع ماشي متجر معروف، هادي علامة خطر.',
    todo: 'ما تعطيش معلومات البطاقة إلا كنت متأكد من المتجر.',
  },
  PAGE_PASSWORD_FIELD: {
    what: 'الصفحة كتطلب كلمة السر.',
    why: 'بوحدها عادية، ولكن خاصك تشوف واش الموقع هو اللي كتسنى.',
    todo: 'دخل غير إلا كنت واثق من الموقع.',
  },
  NO_HTTPS: {
    what: 'هاد الموقع ما كيستعملش الحماية (HTTPS).',
    why: 'أي واحد ف نفس الشبكة يقدر يشوف شنو كتكتب.',
    todo: 'ما تعطيش فيه كلمة السر ولا معلومات البطاقة.',
  },
  DNS_NO_RECORD: {
    what: 'السمية ديال هاد الموقع ما كاينة.',
    why: 'يعني الموقع ما بقاش، ولا السمية مكتوبة غالطة.',
    todo: 'تحقق من السمية، وما تحاولش تدخل معلوماتك.',
  },
  PAGE_UNREACHABLE: {
    what: 'ما قدرناش نفتحو هاد الموقع.',
    why: 'هادشي ما كيعنيش بلي مزيان، غير ما تحققناش منو.',
    todo: 'عاود جرب من بعد، ولا سول صاحب الموقع.',
  },
  DOMAIN_AGE_NEW: {
    what: 'هاد الدومين تسجل هادي {days} يوم.',
    why: 'المواقع اللي جديدة بزاف غالبا كتكون ديال النصب.',
    todo: 'تسنى شوية، وتحقق من السمية قبل ما تشري ولا تدخل معلوماتك.',
  },
  DOMAIN_AGE_YOUNG: {
    what: 'هاد الدومين تسجل هادي {days} يوم، يعني جديد.',
    why: 'المواقع الجديدة خاصها وقت باش تبان واش صادقة.',
    todo: 'ما تعطيش فلوس ولا معلومات شخصية بلا ما تتأكد.',
  },
  DOMAIN_AGE_UNKNOWN: {
    what: 'ما قدرناش نعرفو عمر الدومين.',
    why: 'هادي معلومة ناقصة، ماشي مشكل ف حد ذاتها.',
    todo: 'ما كاين شي حاجة خاصة تديرها، غير بقى حذر.',
  },
  URL_INVALID: {
    what: 'هادشي ماشي رابط صحيح.',
    why: 'يمكن تكون السمية مكتوبة غالطة ولا ناقصة.',
    todo: 'عاود كتب الرابط كامل، بحال example.com.',
  },
};

const CLEAN: Finding = {
  what: 'ما لقينا حتى شي مشكل ف هاد الموقع.',
  why: 'فحصنا الحماية (HTTPS)، لائحة المواقع الخطيرة، عمر الدومين، والصفحة نفسها.',
  todo: 'بقى حذر: حتى إلا كان كلشي مزيان، هادشي ماشي ضمان 100%.',
};

const NOTHING_VERIFIED: Finding = {
  what: 'ما قدرناش نتحققو من هاد الموقع دابا.',
  why: 'يعني ما عندناش معلومة كافية باش نقولو ليك واش مزيان ولا لا.',
  todo: 'عاود جرب من بعد، ولا تحقق من الموقع بنفسك.',
};

const SEVERITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, info: 3 };

function fill(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in params ? String(params[key]) : match));
}

/**
 * The Darija explanation for one scan: what is wrong, why it matters, what to
 * do first. Never more than three lines, never a line for a code the scanner
 * did not emit.
 */
export function explainInDarija(verdict: Verdict, signals: DarijaSignal[] | undefined, limit = 3): string[] {
  const list = Array.isArray(signals) ? signals : [];
  const problems = list
    .filter((signal) => signal.code !== 'NO_SIGNALS' && FINDINGS[signal.code])
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 4) - (SEVERITY_ORDER[b.severity] ?? 4));

  // Nothing was verified: say that, rather than dressing it up as a result.
  if (verdict === 'unknown' && problems.length === 0) {
    return [NOTHING_VERIFIED.what, NOTHING_VERIFIED.why, NOTHING_VERIFIED.todo].slice(0, limit);
  }

  // Safe means the checks ran and found nothing. Informational notes (a
  // registry that did not answer, say) stay in the footnote the UI already
  // shows, so they do not turn a clean result into an alarming one.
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
export const DARIJA_CODES = Object.keys(FINDINGS);
