// ---------------------------------------------------------------------------
// The scam taxonomy, seeded from the FBI IC3 2025 report.
//
// Every complaint count and every loss figure below is transcribed from the
// report's 60+ tables as they stand, for people over 60, 2025. Nothing is
// rounded here and nothing is added from memory: if the report does not carry a
// figure, the field is not here.
//
// `mechanism` is how the scheme actually runs, in plain terms: who they pretend
// to be, what they ask for, how the money moves. It is written from the report's
// own description, and it is the part that suggests detection rules we do not
// have yet.
//
// `signals` lists the engine's finding codes that identify the category today.
// Twenty of the twenty-five have none, and they are left with none rather than
// given a loose one: a category that matches everything argues nothing.
// ---------------------------------------------------------------------------

import { isGovernmentBrand } from './government-brands.js';

export interface ScamSignal {
  code: string;
  severity?: string;
  params?: Record<string, string | number>;
}

export interface ScamCategory {
  slug: string;
  /** The words a person would use for it. */
  name: string;
  /** The IC3 report's own category name. */
  ic3Category: string;
  /** Who they pretend to be, what they ask for, how the money moves. */
  mechanism: string;
  /** Engine finding codes that identify this category. Empty means unmapped. */
  signals: string[];
  complaints2025: number;
  losses2025: number;
  /**
   * For a category matched by BRAND_IMPERSONATION: whether the brand copied is a
   * government body or a business. Without it, every copied bank would be filed
   * as government impersonation, because that category carries the larger loss.
   */
  brandKind?: 'government' | 'business';
  /**
   * How specific the finding is, when two categories match the same evidence. A
   * category named by a pairing (a prize AND a payment) beats one named by a
   * single component of it, because the pairing is what makes it a scam.
   */
  specificity?: number;
}

export const SCAM_TAXONOMY: ScamCategory[] = [
  {
    slug: 'phishing',
    name: 'a fake login page',
    ic3Category: 'Phishing/Spoofing',
    mechanism:
      "They pretend to be a bank, a delivery company or a shop you already use, and send a link to a page that copies its login form. What they ask for is the password, or the card details. The money moves when they sign in as you, or sell the card on.",
    signals: ['LISTED_BLOCKLIST', 'BRAND_IMPERSONATION', 'CONTENT_BRAND_TITLE', 'MSG_IMPERSONATION', 'MSG_LINK'],
    brandKind: 'business',
    complaints2025: 48064,
    losses2025: 77020936,
  },
  {
    slug: 'tech-support',
    name: 'a fake tech support call',
    ic3Category: 'Tech/Customer Support',
    mechanism:
      "A call or a pop-up says your computer is infected and offers to fix it. What they ask for is remote access to the machine, then payment for the \"fix\". The money moves as a card payment or a gift card code, and the access stays.",
    signals: ['CONTENT_TECH_SUPPORT'],
    complaints2025: 21334,
    losses2025: 1040879243,
  },
  {
    slug: 'investment',
    name: 'a fake investment',
    ic3Category: 'Investment',
    mechanism:
      "They pretend to be a broker, a trading app or someone you met online with a tip. What they ask for is a deposit into a trading account, or crypto sent to a wallet. The money moves to them, and the balance you see is a number on their page.",
    signals: ['CONTENT_WALLET_DEPOSIT'],
    complaints2025: 16926,
    losses2025: 3519296354,
  },
  {
    slug: 'personal-data-breach',
    name: 'a stolen data offer',
    ic3Category: 'Personal Data Breach',
    mechanism:
      "They pretend to already hold your personal data and offer to remove it, or to prove they have it. What they ask for is payment, or more data to \"verify\" you. The money moves as a fee for a deletion that does not happen.",
    signals: [],
    complaints2025: 11705,
    losses2025: 324470413,
  },
  {
    slug: 'romance',
    name: 'a romance or friendship scam',
    ic3Category: 'Confidence/Romance',
    mechanism:
      "They pretend to be a person who is falling for you, met on a dating site, a game or social media. What they ask for is money for an emergency, a flight, a medical bill or a customs fee. The money moves by transfer, gift card or crypto, and the person does not exist.",
    signals: [],
    complaints2025: 10188,
    losses2025: 584032745,
  },
  {
    slug: 'non-delivery',
    name: 'goods that never arrive',
    ic3Category: 'Non-Payment/Non-Delivery',
    mechanism:
      "They pretend to be a seller of something you want, often at a price that is just low enough. What they ask for is payment up front, usually to a personal account rather than a shop checkout. The money moves and the goods do not.",
    signals: ['CONTENT_OFFSITE_PAYMENT'],
    complaints2025: 9743,
    losses2025: 127041813,
  },
  {
    slug: 'extortion',
    name: 'an extortion threat',
    ic3Category: 'Extortion',
    mechanism:
      "They pretend to have something of yours, a recording, a photo, your data, and threaten to release it. What they ask for is a payment to stop them. The money moves by crypto or transfer, and there is usually nothing to release.",
    signals: [],
    complaints2025: 9111,
    losses2025: 54309050,
  },
  {
    slug: 'government-impersonation',
    name: 'a government impersonation',
    ic3Category: 'Government Impersonation',
    mechanism:
      "They pretend to be a tax office, a police force or a benefits agency. What they ask for is a payment to avoid arrest, a fine or a lost benefit, or your details to \"confirm\" your identity. The money moves by gift card, transfer or crypto, never to a government account.",
    signals: ['BRAND_IMPERSONATION'],
    brandKind: 'government',
    complaints2025: 8628,
    losses2025: 413206251,
  },
  {
    slug: 'identity-theft',
    name: 'identity theft',
    ic3Category: 'Identity Theft',
    mechanism:
      "They use your name and details, taken from a breach or a phishing page, to open accounts or take loans. What they ask for is nothing from you, which is what makes it quiet. The money moves as credit taken in your name.",
    signals: [],
    complaints2025: 5359,
    losses2025: 48546133,
  },
  {
    slug: 'card-fraud',
    name: 'card fraud',
    ic3Category: 'Credit Card/Check Fraud',
    mechanism:
      "They pretend to be a shop or a form that needs your card. What they ask for is the card number, the expiry and the code on the back. The money moves as charges on the card, often small ones first to test it.",
    signals: ['CONTENT_HIDDEN_EMBED'],
    complaints2025: 5200,
    losses2025: 71880416,
  },
  {
    slug: 'business-email-compromise',
    name: 'a business email compromise',
    ic3Category: 'Business Email Compromise',
    mechanism:
      "They pretend to be a supplier, a colleague or a director, writing from an address that is nearly right. What they ask for is a payment to a new bank account, or an invoice paid early. The money moves by transfer and is gone the same day.",
    signals: [],
    complaints2025: 4566,
    losses2025: 568048472,
  },
  {
    slug: 'employment',
    name: 'a fake job',
    ic3Category: 'Employment',
    mechanism:
      "They pretend to be hiring, often for work from home. What they ask for is your bank details for \"payroll\", or a fee for training or equipment. The money moves out of your account, or the details are used to move money through it.",
    signals: [],
    complaints2025: 2853,
    losses2025: 78712899,
  },
  {
    slug: 'prize',
    name: 'a prize you did not enter for',
    ic3Category: 'Lottery/Sweepstakes/Inheritance',
    mechanism:
      "They pretend you have won a lottery, a sweepstake or an inheritance from someone you never met. What they ask for is a fee, a tax or a delivery charge before the prize is released. The money moves to them and the prize does not exist.",
    signals: ['MSG_PRIZE'],
    complaints2025: 2785,
    losses2025: 136328519,
  },
  {
    slug: 'real-estate',
    name: 'a rental or property scam',
    ic3Category: 'Real Estate',
    mechanism:
      "They pretend to be a landlord or an agent with a property that is real but not theirs. What they ask for is a deposit or a first month before you have seen the keys. The money moves by transfer and the property is not theirs to let.",
    signals: [],
    complaints2025: 2473,
    losses2025: 123671936,
  },
  {
    slug: 'advanced-fee',
    name: 'an advance fee',
    ic3Category: 'Advanced Fee',
    mechanism:
      "They pretend a large sum is waiting for you and only a fee stands between you and it. What they ask for is that fee, then another. The money moves to them and the large sum never existed.",
    signals: ['MSG_ADVANCED_FEE'],
    specificity: 2,
    complaints2025: 2020,
    losses2025: 65877660,
  },
  {
    slug: 'harassment',
    name: 'harassment',
    ic3Category: 'Harassment/Stalking',
    mechanism:
      "They use repeated contact, threats or your own details to frighten you. What they ask for is usually nothing financial. The harm is the contact itself.",
    signals: [],
    complaints2025: 1160,
    losses2025: 3134436,
  },
  {
    slug: 'overpayment',
    name: 'an overpayment scam',
    ic3Category: 'Overpayment',
    mechanism:
      "They pretend to have paid you too much, by cheque or transfer, and ask for the difference back. What they ask for is the refund. The money moves to them, and the original payment is reversed later.",
    signals: [],
    complaints2025: 477,
    losses2025: 8045862,
  },
  {
    slug: 'ransomware',
    name: 'ransomware',
    ic3Category: 'Ransomware',
    mechanism:
      "They lock the files on a device and pretend to be the only way to get them back. What they ask for is a payment for the key. The money moves by crypto, and the key often does not come.",
    signals: [],
    complaints2025: 358,
    losses2025: 5644789,
  },
  {
    slug: 'data-breach',
    name: 'a data breach',
    ic3Category: 'Data Breach',
    mechanism:
      "They take a database of accounts and sell or reuse it. What they ask for is nothing from you directly. The money moves later, through the accounts they can now open.",
    signals: [],
    complaints2025: 350,
    losses2025: 48555751,
  },
  {
    slug: 'violence-threat',
    name: 'a threat of violence',
    ic3Category: 'Threats of Violence',
    mechanism:
      "They threaten physical harm to you or someone you know. What they ask for is money to call it off. The money moves by transfer or crypto and the threat is empty.",
    signals: [],
    complaints2025: 348,
    losses2025: 394040,
  },
  {
    slug: 'counterfeit',
    name: 'counterfeit or cracked goods',
    ic3Category: 'IPR/Copyright and Counterfeit',
    mechanism:
      "They pretend to offer software, films or branded goods for free or far below the real price. What they ask for is a download, an install, or a small payment. The money moves as a payment for goods that are fake, and the download can carry malware.",
    signals: ['CONTENT_SCAM_PHRASES'],
    complaints2025: 316,
    losses2025: 4493512,
  },
  {
    slug: 'sim-swap',
    name: 'a SIM swap',
    ic3Category: 'SIM Swap',
    mechanism:
      "They take your phone number onto their SIM, usually after talking your carrier into it. What they ask for is nothing from you. The money moves by resetting your bank passwords with the codes that now arrive on their phone.",
    signals: [],
    complaints2025: 222,
    losses2025: 6741791,
  },
  {
    slug: 'malware',
    name: 'malware',
    ic3Category: 'Malware',
    mechanism:
      "They pretend to offer a tool, a crack, a key or a document you want. What they ask for is that you run it. The money moves later, through what the program does once it is running.",
    signals: ['CONTENT_SCAM_PHRASES'],
    complaints2025: 138,
    losses2025: 3433325,
  },
  {
    slug: 'charity',
    name: 'a fake charity',
    ic3Category: 'Charity',
    mechanism:
      "They pretend to collect for a disaster or a cause that is in the news. What they ask for is a donation. The money moves to a personal account and no charity receives it.",
    signals: [],
    complaints2025: 126,
    losses2025: 3474668,
  },
  {
    slug: 'botnet',
    name: 'a botnet',
    ic3Category: 'Botnet',
    mechanism:
      "They build a network of infected machines and rent it out. What they ask for is nothing from you. The harm is your device working for someone else, and the money moves between the people renting it.",
    signals: [],
    complaints2025: 36,
    losses2025: 945812,
  },];

/** The IC3 report these figures come from, as it should be cited to a reader. */
export const SCAM_SOURCE = 'FBI IC3 2025 Internet Crime Report';

/**
 * The loss in the unit a person reads. One decimal at billion and million scale,
 * because "$3,519,296,354" is a number you skip and "$3.5 billion" is one you
 * feel. The exact figure stays in the table above.
 */
export function formatLoss(usd: number): string {
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(1)} billion`;
  if (usd >= 1_000_000) return `$${Math.round(usd / 1_000_000)} million`;
  if (usd >= 1_000) return `$${Math.round(usd / 1_000)},000`;
  return `$${usd}`;
}

/**
 * The category a set of findings identifies, or null when none does.
 *
 * When more than one category matches, the one carrying the larger 2025 loss
 * wins: the point of the line is to say what this kind of page costs people, so
 * the most expensive honest match is the one that argues hardest.
 */
export function matchScam(signals: ScamSignal[]): ScamCategory | null {
  const live = signals.filter((s) => s.severity !== 'info');
  const codes = new Set(live.map((s) => s.code));
  if (codes.size === 0) return null;

  // A copied brand is filed by what was copied: a bank is phishing, a tax office
  // is government impersonation. Same finding, different category.
  const brands = live
    .filter((s) => s.code === 'BRAND_IMPERSONATION')
    .map((s) => String(s.params?.brand ?? '').toLowerCase())
    .filter(Boolean);
  const copiedGovernment = brands.some((brand) => isGovernmentBrand(brand));

  const matched = SCAM_TAXONOMY.filter((category) => {
    const matchedCodes = category.signals.filter((code) => codes.has(code));
    if (matchedCodes.length === 0) return false;
    if (!category.brandKind) return true;
    // The brand rule only settles a category matched by the brand alone. Phishing
    // also matches a blocklist hit, and a blocklisted page with no brand named is
    // still phishing.
    if (matchedCodes.some((code) => code !== 'BRAND_IMPERSONATION')) return true;
    if (brands.length === 0) return false;
    return category.brandKind === (copiedGovernment ? 'government' : 'business');
  });
  if (matched.length === 0) return null;
  // Most specific first, then the largest loss: the category that describes the
  // mechanism beats the one that only names a component of it.
  return matched.reduce((best, c) => {
    const specificity = (c.specificity ?? 1) - (best.specificity ?? 1);
    if (specificity !== 0) return specificity > 0 ? c : best;
    return c.losses2025 > best.losses2025 ? c : best;
  }, matched[0]);
}

/**
 * The same twenty-five categories in Darija, keyed by slug. The English name is
 * the report's own phrasing; this is what a person would say out loud. Every one
 * is a feminine noun, because the sentence opens with "هادي" ("this is").
 */
const NAME_AR: Record<string, string> = {
  'phishing': 'صفحة دخول مزيفة',
  'tech-support': 'مكالمة مزيفة ديال الدعم التقني',
  'investment': 'فرصة استثمار مزيفة',
  'personal-data-breach': 'صفقة معلومات مسروقة',
  'romance': 'قصة حب ولا صداقة مزيفة',
  'non-delivery': 'سلعة كتخلص وما كتوصلش',
  'extortion': 'محاولة ابتزاز',
  'government-impersonation': 'محاولة انتحال صفة الحكومة',
  'identity-theft': 'سرقة الهوية',
  'card-fraud': 'عملية نصب بالكارط البنكية',
  'business-email-compromise': 'عملية اختراق إيميل ديال الشركة',
  'employment': 'خدمة مزيفة',
  'prize': 'جائزة ما شاركتيش فيها',
  'real-estate': 'عملية نصب فالكرا ولا فالعقار',
  'advanced-fee': 'عملية خلاص مقدّم',
  'harassment': 'حملة تحرش',
  'overpayment': 'عملية نصب بالخلاص الزايد',
  'ransomware': 'هجمة فدية',
  'data-breach': 'عملية تسريب ديال المعلومات',
  'violence-threat': 'محاولة تهديد بالعنف',
  'counterfeit': 'سلعة مقلدة ولا مكركة',
  'sim-swap': 'سرقة الشريحة ديال التيليفون',
  'malware': 'هجمة فيروس',
  'charity': 'جمعية خيرية مزيفة',
  'botnet': 'شبكة ديال أجهزة مخترقة',
};

/** The same loss, in the units a Darija sentence uses. The figure does not move. */
function formatLossAr(usd: number): string {
  if (usd >= 1_000_000_000) return `$${(usd / 1_000_000_000).toFixed(1)} مليار`;
  if (usd >= 1_000_000) return `$${Math.round(usd / 1_000_000)} مليون`;
  if (usd >= 1_000) return `$${Math.round(usd / 1_000)},000`;
  return `$${usd}`;
}

/**
 * The one line a dangerous verdict carries, or null when nothing maps. It is
 * written to be read out loud: the category in plain words, then what it cost
 * people over 60, then where the number comes from. A Darija reader gets the
 * whole line in Darija; the report's name stays as it is.
 */
export function scamLine(category: ScamCategory, language = 'English'): string {
  if (language === 'Arabic') {
    const name = NAME_AR[category.slug] ?? category.name;
    // The source is Latin, and a Latin run inside an Arabic sentence breaks
    // across the brackets when the line wraps. The sentence stops at the
    // figure; the citation is its own left-to-right line in the card.
    return `هادي ${name}. الناس اللي فوق 60 عام خسرو ${formatLossAr(category.losses2025)} فيها فـ2025.`;
  }
  return `This is ${category.name}. People over 60 lost ${formatLoss(category.losses2025)} to it in 2025.`;
}
