// ---------------------------------------------------------------------------
// The numbers Moroccan institutions publish themselves.
//
// Every entry was read on the institution's own site, on the date in
// `verifiedAt`, and the page is in `source`. Nothing here comes from a
// comparison site, a directory or memory: a number that was not published by
// the institution is not in this file, however plausible it looks.
//
// What a match means, and what it does not:
//   - a match says this is a channel the institution publishes. It does not say
//     the message came from them. A sender's number can be spoofed, and a scam
//     can quote a real number next to a fake demand.
//   - a miss says we hold nothing on that number. It does not say the number is
//     not the institution's, because our list is not their list.
//   - the mobile/fixed distinction lives in moroccan-numbers.ts and is never
//     used to decide identity: MAMDA and MCMA publish mobile numbers as their
//     own contact lines, and a fixed number can be spoofed just as easily.
//
// Re-read the sources before changing an entry, and re-check the list
// periodically: a bank that changes its customer service number leaves a stale
// entry behind, and a stale entry is worse than none.
//
// Deliberately absent: anything built from user reports about personal numbers.
// A phone number is personal data under law 09-08 and the CNDP's guidance, so
// collecting reports about private numbers needs its own legal design (what is
// stored, for how long, with whose consent) before it can exist.
// ---------------------------------------------------------------------------

import type { MoroccanNumber } from './moroccan-numbers.js';

export type SenderCategory = 'bank' | 'insurance' | 'transport' | 'telecom' | 'government';

export interface OfficialSender {
  id: string;
  institution: string;
  institutionAr: string;
  category: SenderCategory;
  /** Digits as dialled in Morocco: "0522060000", or a short code such as "4747". */
  national: string;
  /** The E.164 form of a full number; null for a short code. */
  e164: string | null;
  /** What the number is for, in the institution's own words. */
  purpose: string;
  purposeAr: string;
  /** The page the number was read from. */
  source: string;
  /** The day that page was read. */
  verifiedAt: string;
}

export const OFFICIAL_SENDERS: OfficialSender[] = [
  // --- Banks -------------------------------------------------------------
  {
    id: 'cih-crc',
    institution: 'CIH Bank',
    institutionAr: 'CIH بنك',
    category: 'bank',
    national: '4747',
    e164: null,
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://cihbank.ma/etre-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'attijariwafa-crc',
    institution: 'Attijariwafa Bank',
    institutionAr: 'التجاري وفا بنك',
    category: 'bank',
    national: '0522588888',
    e164: '+212522588888',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.attijariwafabank.com/fr/contact-groupe',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'bcp-sos',
    institution: 'Banque Centrale Populaire',
    institutionAr: 'البنك الشعبي',
    category: 'bank',
    national: '0522060000',
    e164: '+212522060000',
    purpose: 'the lost-and-stolen card line, day and night',
    purposeAr: 'خط السرقة والضياع، ليل ونهار',
    source: 'https://www.groupebcp.com/fr/Pages/sosurgence.aspx',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'bcp-crc',
    institution: 'Banque Centrale Populaire',
    institutionAr: 'البنك الشعبي',
    category: 'bank',
    national: '0802002666',
    e164: '+212802002666',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://particulier.groupebcp.com/fr/Pages/Contact.aspx',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'bcp-2121',
    institution: 'Banque Centrale Populaire',
    institutionAr: 'البنك الشعبي',
    category: 'bank',
    national: '2121',
    e164: null,
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://particulier.groupebcp.com/fr/Pages/Contact.aspx',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'boa-crc',
    institution: 'Bank of Africa',
    institutionAr: 'بنك إفريقيا',
    category: 'bank',
    national: '0801008100',
    e164: '+212801008100',
    purpose: 'the customer service line, day and night',
    purposeAr: 'مركز الاتصال، ليل ونهار',
    source: 'https://www.bankofafrica.ma/fr/contact',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'boa-abroad',
    institution: 'Bank of Africa',
    institutionAr: 'بنك إفريقيا',
    category: 'bank',
    national: '0522421542',
    e164: '+212522421542',
    purpose: 'the customer service line from abroad',
    purposeAr: 'مركز الاتصال من الخارج',
    source: 'https://www.bankofafrica.ma/fr/contact',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'cdm-3232',
    institution: 'Crédit du Maroc',
    institutionAr: 'كريدي دي ماروك',
    category: 'bank',
    national: '3232',
    e164: null,
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.creditdumaroc.ma/particulier/reclamation',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'cdm-abroad',
    institution: 'Crédit du Maroc',
    institutionAr: 'كريدي دي ماروك',
    category: 'bank',
    national: '0522477477',
    e164: '+212522477477',
    purpose: 'the customer service line from abroad',
    purposeAr: 'مركز الاتصال من الخارج',
    source: 'https://www.creditdumaroc.ma/particulier/reclamation',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'baridbank-crc',
    institution: 'Al Barid Bank',
    institutionAr: 'بريد بنك',
    category: 'bank',
    national: '0802003232',
    e164: '+212802003232',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.albaridbank.ma/fr/demande-information',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'bmci-2828',
    institution: 'BMCI',
    institutionAr: 'BMCI',
    category: 'bank',
    national: '2828',
    e164: null,
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.bmci.ma/',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'bkam-standard',
    institution: 'Bank Al-Maghrib',
    institutionAr: 'بنك المغرب',
    category: 'bank',
    national: '0802001111',
    e164: '+212802001111',
    purpose: 'the main switchboard',
    purposeAr: 'الرقم العام',
    source: 'https://www.bkam.ma/A-propos/Organisation/Contact',
    verifiedAt: '2026-12-18',
  },

  // --- Insurance ---------------------------------------------------------
  {
    id: 'wafa-crc',
    institution: 'Wafa Assurance',
    institutionAr: 'وفا للتأمين',
    category: 'insurance',
    national: '0522545558',
    e164: '+212522545558',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.wafaassurance.ma/fr',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'wafa-assistance',
    institution: 'Wafa Assurance',
    institutionAr: 'وفا للتأمين',
    category: 'insurance',
    national: '0522582900',
    e164: '+212522582900',
    purpose: 'the assistance line',
    purposeAr: 'خط المساعدة',
    source: 'https://www.wafaassurance.ma/fr',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'sanlam-crc',
    institution: 'Sanlam Maroc',
    institutionAr: 'سانلام',
    category: 'insurance',
    national: '0522420606',
    e164: '+212522420606',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.sanlam.ma/fr/contact/',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'rma-auto',
    institution: 'RMA Assurance',
    institutionAr: 'RMA',
    category: 'insurance',
    national: '2526',
    e164: null,
    purpose: 'the motor insurance claims line',
    purposeAr: 'مركز الاتصال للتأمين على السيارات',
    source: 'https://www.rmaassurance.com/fr/nous-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'rma-work-accidents',
    institution: 'RMA Assurance',
    institutionAr: 'RMA',
    category: 'insurance',
    national: '0522262636',
    e164: '+212522262636',
    purpose: 'the workplace-accident line',
    purposeAr: 'مصلحة حوادث الشغل',
    source: 'https://www.rmaassurance.com/fr/nous-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'mamda-contact',
    institution: 'MAMDA',
    institutionAr: 'MAMDA',
    category: 'insurance',
    national: '0666151515',
    e164: '+212666151515',
    purpose: 'the contact line',
    purposeAr: 'خط الاتصال',
    source: 'https://www.mamda-mcma.ma/contact',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'mcma-contact',
    institution: 'MCMA',
    institutionAr: 'MCMA',
    category: 'insurance',
    national: '0666161616',
    e164: '+212666161616',
    purpose: 'the contact line',
    purposeAr: 'خط الاتصال',
    source: 'https://www.mamda-mcma.ma/contact',
    verifiedAt: '2026-12-18',
  },

  // --- Transport and delivery -------------------------------------------
  {
    id: 'ctm-crc',
    institution: 'CTM',
    institutionAr: 'CTM',
    category: 'transport',
    national: '0521640640',
    e164: '+212521640640',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://ctm.ma/aide-et-faq-ctm/',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'ram-maroc-1',
    institution: 'Royal Air Maroc',
    institutionAr: 'الخطوط الملكية المغربية',
    category: 'transport',
    national: '0890000800',
    e164: '+212890000800',
    purpose: 'the customer service line in Morocco',
    purposeAr: 'مركز الاتصال فالمغرب',
    source: 'https://www.royalairmaroc.com/fr-fr/information/nous-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'ram-maroc-2',
    institution: 'Royal Air Maroc',
    institutionAr: 'الخطوط الملكية المغربية',
    category: 'transport',
    national: '0802039797',
    e164: '+212802039797',
    purpose: 'the customer service line in Morocco',
    purposeAr: 'مركز الاتصال فالمغرب',
    source: 'https://www.royalairmaroc.com/fr-fr/information/nous-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'ram-short',
    institution: 'Royal Air Maroc',
    institutionAr: 'الخطوط الملكية المغربية',
    category: 'transport',
    national: '3260',
    e164: null,
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.royalairmaroc.com/fr-fr/information/nous-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'ram-abroad',
    institution: 'Royal Air Maroc',
    institutionAr: 'الخطوط الملكية المغربية',
    category: 'transport',
    national: '0522489797',
    e164: '+212522489797',
    purpose: 'the customer service line from abroad',
    purposeAr: 'مركز الاتصال من الخارج',
    source: 'https://www.royalairmaroc.com/fr-fr/information/nous-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'cathedis-crc',
    institution: 'Cathedis',
    institutionAr: 'كاثيديس',
    category: 'transport',
    national: '0520255255',
    e164: '+212520255255',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.cathedis.ma/fr/contact/',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'ozone-crc',
    institution: 'Ozone Express',
    institutionAr: 'أوزون إكسبريس',
    category: 'transport',
    national: '0520919919',
    e164: '+212520919919',
    purpose: 'the customer service line',
    purposeAr: 'مركز الاتصال',
    source: 'https://ozonexpress.ma/contact',
    verifiedAt: '2026-12-18',
  },

  // --- Telecom -----------------------------------------------------------
  {
    id: 'iam-888',
    institution: 'Maroc Telecom',
    institutionAr: 'اتصالات المغرب',
    category: 'telecom',
    national: '888',
    e164: null,
    purpose: 'the customer service line for mobile and prepaid internet',
    purposeAr: 'خدمة الزبناء للموبايل والأنترنت المسبق',
    source: 'https://selfcare.iam.ma/Pages/FAQ.aspx',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'iam-0801-888',
    institution: 'Maroc Telecom',
    institutionAr: 'اتصالات المغرب',
    category: 'telecom',
    national: '0801000888',
    e164: '+212801000888',
    purpose: 'the customer service line for mobile and prepaid internet',
    purposeAr: 'خدمة الزبناء للموبايل والأنترنت المسبق',
    source: 'https://selfcare.iam.ma/Pages/FAQ.aspx',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'iam-777',
    institution: 'Maroc Telecom',
    institutionAr: 'اتصالات المغرب',
    category: 'telecom',
    national: '777',
    e164: null,
    purpose: 'the customer service line for postpaid mobile internet',
    purposeAr: 'خدمة الزبناء ديال الأنترنت الموبايل بالاشتراك',
    source: 'https://selfcare.iam.ma/Pages/FAQ.aspx',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'iam-115',
    institution: 'Maroc Telecom',
    institutionAr: 'اتصالات المغرب',
    category: 'telecom',
    national: '115',
    e164: null,
    purpose: 'the customer service line for ADSL and fibre',
    purposeAr: 'خدمة الزبناء ديال ADSL والألياف',
    source: 'https://selfcare.iam.ma/Pages/FAQ.aspx',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'orange-121',
    institution: 'Orange Maroc',
    institutionAr: 'أورنج المغرب',
    category: 'telecom',
    national: '121',
    e164: null,
    purpose: 'the customer service line',
    purposeAr: 'خدمة الزبناء',
    source: 'https://www.orange.ma/Contactez-nous',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'orange-mobile',
    institution: 'Orange Maroc',
    institutionAr: 'أورنج المغرب',
    category: 'telecom',
    national: '0663121121',
    e164: '+212663121121',
    purpose: 'the customer service line',
    purposeAr: 'خدمة الزبناء',
    source: 'https://www.orange.ma/Contactez-nous',
    verifiedAt: '2026-12-18',
  },

  // --- Government --------------------------------------------------------
  {
    id: 'cnss-3939',
    institution: 'CNSS',
    institutionAr: 'الصندوق الوطني للضمان الاجتماعي',
    category: 'government',
    national: '3939',
    e164: null,
    purpose: 'the call centre',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.cnss.ma/ar/node/789',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'dgi-crc',
    institution: 'Direction Générale des Impôts',
    institutionAr: 'المديرية العامة للضرائب',
    category: 'government',
    national: '0537273727',
    e164: '+212537273727',
    purpose: 'the call centre',
    purposeAr: 'مركز الاتصال',
    source: 'https://www.tax.gov.ma/wps/portal/DGI/Nous-contacter',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'douane-0801007000',
    institution: 'Administration des Douanes',
    institutionAr: 'الجمارك',
    category: 'government',
    national: '0801007000',
    e164: '+212801007000',
    purpose: 'the customs information line',
    purposeAr: 'الرقم الاقتصادي ديال الجمارك',
    source: 'https://www.douane.gov.ma/contact/',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'onee-1',
    institution: 'ONEE',
    institutionAr: 'المكتب الوطني للكهرباء والماء الصالح للشرب',
    category: 'government',
    national: '0537759600',
    e164: '+212537759600',
    purpose: 'the main switchboard',
    purposeAr: 'الرقم العام',
    source: 'https://www.onee.ma/fr/contact',
    verifiedAt: '2026-12-18',
  },
  {
    id: 'onee-2',
    institution: 'ONEE',
    institutionAr: 'المكتب الوطني للكهرباء والماء الصالح للشرب',
    category: 'government',
    national: '0522668080',
    e164: '+212522668080',
    purpose: 'the main switchboard',
    purposeAr: 'الرقم العام',
    source: 'https://www.onee.ma/fr/contact',
    verifiedAt: '2026-12-18',
  },
];

const BY_NATIONAL = new Map(OFFICIAL_SENDERS.map((sender) => [sender.national, sender]));

/** The registry entry for a number, or null when the registry holds nothing on it. */
export function findOfficialSender(number: MoroccanNumber): OfficialSender | null {
  const key = number.national ?? number.digits;
  return BY_NATIONAL.get(key) ?? null;
}
