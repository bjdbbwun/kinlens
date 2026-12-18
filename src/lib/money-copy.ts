// ---------------------------------------------------------------------------
// The words for a money check, in the six languages the app speaks.
//
// They are kept apart from the app's main copy because the rule they carry is
// stricter than the rest: nothing here may call a person a scammer. The screen
// counts reports and gives their dates, and says plainly that no reports is not
// the same as safe.
// ---------------------------------------------------------------------------

export type MoneyLang = 'en' | 'ar' | 'fr' | 'es' | 'de' | 'nl';

export interface MoneyCopy {
  tab: string;
  phoneLabel: string;
  accountLabel: string;
  checkPhone: string;
  checkAccount: string;
  checkNeutral: string;
  placeholder: string;
  check: string;
  checking: string;
  reports: string;      // {n}
  oneReport: string;
  noReports: string;
  noReportsNote: string;
  noReportsNotePhone: string;
  noReportsNoteAccount: string;
  disputePhone: string;
  disputeAccount: string;
  dates: string;        // {first} {last}
  reasons: string;      // {list}
  reportButton: string;
  reasonPrompt: string;
  thanks: string;
  dispute: string;
  invalid: string;
  failed: string;
  reasons_: Record<string, string>;
}

const REASON_EN: Record<string, string> = {
  asked_money: 'asked me for money',
  fake_seller: 'took money, sent nothing',
  fake_buyer: 'fake buyer',
  fake_job: 'fake job offer',
  family_emergency: 'fake family emergency',
  other: 'something else',
};

export const MONEY_COPY: Record<MoneyLang, MoneyCopy> = {
  en: {
    phoneLabel: 'PHONE NUMBER',
    accountLabel: 'BANK ACCOUNT',
    checkPhone: 'Check number',
    checkAccount: 'Check account',
    checkNeutral: 'Check',
    tab: 'Phone or account',
    placeholder: '06 12 34 56 78 or a 24-digit account number',
    check: 'Check number',
    checking: 'Checking…',
    reports: '{n} reports',
    oneReport: '1 report',
    noReports: 'No reports found',
    noReportsNote: 'Nobody has reported this number or account yet. That is not the same as safe.',
    noReportsNotePhone: 'Nobody has reported this number yet. That is not the same as safe.',
    noReportsNoteAccount: 'Nobody has reported this account yet. That is not the same as safe.',
    disputePhone: 'If this is your number, contact us and we will review it.',
    disputeAccount: 'If this is your account, contact us and we will review it.',
    dates: 'First {first} · last {last}',
    reasons: 'Most reported: {list}',
    reportButton: 'Add a report',
    reasonPrompt: 'What happened?',
    thanks: 'Your report was saved. It is anonymous.',
    dispute: 'If this is your number or account, contact us and we will review it.',
    invalid: 'Enter a Moroccan phone number or a 24-digit account number.',
    failed: 'The check could not run. Try again in a moment.',
    reasons_: REASON_EN,
  },
  ar: {
    phoneLabel: 'رقم التيليفون',
    accountLabel: 'الحساب البنكي',
    checkPhone: 'تحقق من الرقم',
    checkAccount: 'تحقق من الحساب',
    checkNeutral: 'تحقق',
    tab: 'تيليفون ولا حساب',
    placeholder: '06 12 34 56 78 ولا رقم حساب من 24 رقم',
    check: 'تحقق من الرقم',
    checking: 'كنتحققو…',
    reports: '{n} تبليغات',
    oneReport: 'تبليغ واحد',
    noReports: 'ما كاين حتى تبليغ',
    noReportsNote: 'ما زال حتى واحد ما بلغ على هاد الرقم ولا الحساب. وهادشي ماشي معناه سالم.',
    noReportsNotePhone: 'ما زال حتى واحد ما بلغ على هاد الرقم. وهادشي ماشي معناه سالم.',
    noReportsNoteAccount: 'ما زال حتى واحد ما بلغ على هاد الحساب. وهادشي ماشي معناه سالم.',
    disputePhone: 'إلا كان هادا الرقم ديالك، تواصل معانا ونراجعوه.',
    disputeAccount: 'إلا كان هادا الحساب ديالك، تواصل معانا ونراجعوه.',
    dates: 'الأول {first} · الآخر {last}',
    reasons: 'أكثر تبليغ: {list}',
    reportButton: 'زيد تبليغ',
    reasonPrompt: 'شنو وقع؟',
    thanks: 'التبليغ ديالك تسجل. وهو بلا اسم.',
    dispute: 'إلا كان هادا الرقم ولا الحساب ديالك، تواصل معانا ونراجعوه.',
    invalid: 'دخل رقم تيليفون مغربي ولا رقم حساب من 24 رقم.',
    failed: 'ما قدرناش نديرو التحقق. عاود جرب من بعد شوية.',
    reasons_: {
      asked_money: 'طلب مني فلوس',
      fake_seller: 'خد الفلوس وما صيفط والو',
      fake_buyer: 'مشتري مزيف',
      fake_job: 'عرض خدمة مزيف',
      family_emergency: 'حالة طوارئ عائلية مزيفة',
      other: 'شي حاجة أخرى',
    },
  },
  fr: {
    phoneLabel: 'NUMÉRO DE TÉLÉPHONE',
    accountLabel: 'COMPTE BANCAIRE',
    checkPhone: 'Vérifier le numéro',
    checkAccount: 'Vérifier le compte',
    checkNeutral: 'Vérifier',
    tab: 'Téléphone ou compte',
    placeholder: '06 12 34 56 78 ou un numéro de compte à 24 chiffres',
    check: 'Vérifier le numéro',
    checking: 'Vérification…',
    reports: '{n} signalements',
    oneReport: '1 signalement',
    noReports: 'Aucun signalement',
    noReportsNote: "Personne n'a encore signalé ce numéro ni ce compte. Ce n'est pas la même chose que sûr.",
    noReportsNotePhone: "Personne n'a encore signalé ce numéro. Ce n'est pas la même chose que sûr.",
    noReportsNoteAccount: "Personne n'a encore signalé ce compte. Ce n'est pas la même chose que sûr.",
    disputePhone: "S'il s'agit de votre numéro, contactez-nous et nous examinerons le dossier.",
    disputeAccount: "S'il s'agit de votre compte, contactez-nous et nous examinerons le dossier.",
    dates: 'Premier {first} · dernier {last}',
    reasons: 'Le plus signalé : {list}',
    reportButton: 'Ajouter un signalement',
    reasonPrompt: "Que s'est-il passé ?",
    thanks: 'Votre signalement est enregistré. Il est anonyme.',
    dispute: "S'il s'agit de votre numéro ou de votre compte, contactez-nous et nous examinerons le dossier.",
    invalid: 'Saisissez un numéro marocain ou un numéro de compte à 24 chiffres.',
    failed: "La vérification n'a pas pu être lancée. Réessayez dans un instant.",
    reasons_: {
      asked_money: "m'a demandé de l'argent",
      fake_seller: 'a pris l’argent sans rien envoyer',
      fake_buyer: 'faux acheteur',
      fake_job: 'fausse offre d’emploi',
      family_emergency: 'fausse urgence familiale',
      other: 'autre chose',
    },
  },
  es: {
    phoneLabel: 'NÚMERO DE TELÉFONO',
    accountLabel: 'CUENTA BANCARIA',
    checkPhone: 'Comprobar el número',
    checkAccount: 'Comprobar la cuenta',
    checkNeutral: 'Comprobar',
    tab: 'Teléfono o cuenta',
    placeholder: '06 12 34 56 78 o un número de cuenta de 24 dígitos',
    check: 'Comprobar el número',
    checking: 'Comprobando…',
    reports: '{n} denuncias',
    oneReport: '1 denuncia',
    noReports: 'No hay denuncias',
    noReportsNote: 'Nadie ha denunciado todavía este número ni esta cuenta. Eso no significa que sea seguro.',
    noReportsNotePhone: 'Nadie ha denunciado todavía este número. Eso no significa que sea seguro.',
    noReportsNoteAccount: 'Nadie ha denunciado todavía esta cuenta. Eso no significa que sea seguro.',
    disputePhone: 'Si este es tu número, escríbenos y lo revisaremos.',
    disputeAccount: 'Si esta es tu cuenta, escríbenos y lo revisaremos.',
    dates: 'Primera {first} · última {last}',
    reasons: 'Lo más denunciado: {list}',
    reportButton: 'Añadir una denuncia',
    reasonPrompt: '¿Qué pasó?',
    thanks: 'Tu denuncia se ha guardado. Es anónima.',
    dispute: 'Si este es tu número o tu cuenta, escríbenos y lo revisaremos.',
    invalid: 'Introduce un número marroquí o un número de cuenta de 24 dígitos.',
    failed: 'La comprobación no pudo ejecutarse. Inténtalo en un momento.',
    reasons_: {
      asked_money: 'me pidió dinero',
      fake_seller: 'cobró y no envió nada',
      fake_buyer: 'comprador falso',
      fake_job: 'oferta de trabajo falsa',
      family_emergency: 'emergencia familiar falsa',
      other: 'otra cosa',
    },
  },
  de: {
    phoneLabel: 'TELEFONNUMMER',
    accountLabel: 'BANKVERBINDUNG',
    checkPhone: 'Nummer prüfen',
    checkAccount: 'Konto prüfen',
    checkNeutral: 'Prüfen',
    tab: 'Telefon oder Konto',
    placeholder: '06 12 34 56 78 oder eine 24-stellige Kontonummer',
    check: 'Nummer prüfen',
    checking: 'Wird geprüft…',
    reports: '{n} Meldungen',
    oneReport: '1 Meldung',
    noReports: 'Keine Meldungen',
    noReportsNote: 'Niemand hat diese Nummer oder dieses Konto bisher gemeldet. Das ist nicht dasselbe wie sicher.',
    noReportsNotePhone: 'Niemand hat diese Nummer bisher gemeldet. Das ist nicht dasselbe wie sicher.',
    noReportsNoteAccount: 'Niemand hat dieses Konto bisher gemeldet. Das ist nicht dasselbe wie sicher.',
    disputePhone: 'Wenn das deine Nummer ist, melde dich, wir prüfen es.',
    disputeAccount: 'Wenn das dein Konto ist, melde dich, wir prüfen es.',
    dates: 'Erste {first} · letzte {last}',
    reasons: 'Am häufigsten gemeldet: {list}',
    reportButton: 'Meldung hinzufügen',
    reasonPrompt: 'Was ist passiert?',
    thanks: 'Deine Meldung wurde gespeichert. Sie ist anonym.',
    dispute: 'Wenn das deine Nummer oder dein Konto ist, melde dich, wir prüfen es.',
    invalid: 'Gib eine marokkanische Telefonnummer oder eine 24-stellige Kontonummer ein.',
    failed: 'Die Prüfung konnte nicht laufen. Versuche es gleich noch einmal.',
    reasons_: {
      asked_money: 'hat mich um Geld gebeten',
      fake_seller: 'nahm Geld, schickte nichts',
      fake_buyer: 'falscher Käufer',
      fake_job: 'falsches Jobangebot',
      family_emergency: 'falscher Familiennotfall',
      other: 'etwas anderes',
    },
  },
  nl: {
    phoneLabel: 'TELEFOONNUMMER',
    accountLabel: 'BANKREKENING',
    checkPhone: 'Nummer controleren',
    checkAccount: 'Rekening controleren',
    checkNeutral: 'Controleren',
    tab: 'Telefoon of rekening',
    placeholder: '06 12 34 56 78 of een rekeningnummer van 24 cijfers',
    check: 'Nummer controleren',
    checking: 'Bezig met controleren…',
    reports: '{n} meldingen',
    oneReport: '1 melding',
    noReports: 'Geen meldingen',
    noReportsNote: 'Niemand heeft dit nummer of deze rekening gemeld. Dat is niet hetzelfde als veilig.',
    noReportsNotePhone: 'Niemand heeft dit nummer gemeld. Dat is niet hetzelfde als veilig.',
    noReportsNoteAccount: 'Niemand heeft deze rekening gemeld. Dat is niet hetzelfde als veilig.',
    disputePhone: 'Is dit jouw nummer, neem contact op dan bekijken we het.',
    disputeAccount: 'Is dit jouw rekening, neem contact op dan bekijken we het.',
    dates: 'Eerste {first} · laatste {last}',
    reasons: 'Meest gemeld: {list}',
    reportButton: 'Melding toevoegen',
    reasonPrompt: 'Wat is er gebeurd?',
    thanks: 'Je melding is opgeslagen. Hij is anoniem.',
    dispute: 'Is dit jouw nummer of rekening, neem contact op dan bekijken we het.',
    invalid: 'Voer een Marokkaans telefoonnummer of een rekeningnummer van 24 cijfers in.',
    failed: 'De controle kon niet worden uitgevoerd. Probeer het zo opnieuw.',
    reasons_: {
      asked_money: 'vroeg me om geld',
      fake_seller: 'nam geld, stuurde niets',
      fake_buyer: 'nepkoper',
      fake_job: 'nepvacature',
      family_emergency: 'nep familienoodgeval',
      other: 'iets anders',
    },
  },
};

export function moneyCopy(language: string): MoneyCopy {
  const key = (language || '').toLowerCase();
  if (key.startsWith('ar') || key === 'arabic') return MONEY_COPY.ar;
  if (key.startsWith('fr') || key === 'french') return MONEY_COPY.fr;
  if (key.startsWith('es') || key === 'spanish') return MONEY_COPY.es;
  if (key.startsWith('de') || key === 'german') return MONEY_COPY.de;
  if (key.startsWith('nl') || key === 'dutch') return MONEY_COPY.nl;
  return MONEY_COPY.en;
}
