// Turns the codes the scan returns into one short sentence each, in the
// reader's language. Every sentence restates a measured fact: nothing here
// adds a claim the server did not check.

export interface ScanSignal {
  code: string;
  severity: 'high' | 'medium' | 'low' | 'info';
  params?: Record<string, string | number>;
}

type Lang = 'en' | 'ar' | 'fr' | 'es' | 'de' | 'nl';

const LANG_BY_NAME: Record<string, Lang> = {
  English: 'en',
  Arabic: 'ar',
  French: 'fr',
  Spanish: 'es',
  German: 'de',
  Dutch: 'nl',
};

const TEMPLATES: Record<Lang, Record<string, string>> = {
  en: {
    LISTED_BLOCKLIST: 'This address is on a public list of known bad domains ({source}).',
    DNS_NO_RECORD: 'The domain name does not resolve, so nothing could be opened.',
    DOMAIN_AGE_NEW: 'The domain was registered {days} days ago.',
    DOMAIN_AGE_YOUNG: 'The domain was registered {days} days ago, which is recent.',
    DOMAIN_AGE_UNKNOWN: 'The registry did not return a registration date.',
    BRAND_IMPERSONATION: 'The address imitates {brand} without belonging to it.',
    MANY_REDIRECTS: 'Opening it went through {count} redirects.',
    CROSS_DOMAIN_REDIRECT: 'It redirected to another domain ({count} redirects).',
    NO_HTTPS: 'The site does not use HTTPS, so the connection is not encrypted.',
    PAGE_PASSWORD_FIELD: 'The page asks for a password.',
    PAGE_CARD_FIELD: 'The page asks for card details.',
    PAGE_CROSS_ORIGIN_FORM: 'The page sends what you type to another domain.',
    PAGE_UNREACHABLE: 'The page could not be opened, so its content was not checked.',
    NO_SIGNALS: 'None of the checks found a problem.',
    URL_INVALID: 'That is not a valid web address.',
  },
  ar: {
    LISTED_BLOCKLIST: 'هذا العنوان مدرج في قائمة عامة للنطاقات السيئة المعروفة ({source}).',
    DNS_NO_RECORD: 'اسم النطاق لا يُحلّ إلى عنوان، لذلك تعذّر فتح الموقع.',
    DOMAIN_AGE_NEW: 'سُجّل النطاق قبل {days} يوماً.',
    DOMAIN_AGE_YOUNG: 'سُجّل النطاق قبل {days} يوماً، وهذا حديث.',
    DOMAIN_AGE_UNKNOWN: 'لم يُرجع السجل تاريخ التسجيل.',
    BRAND_IMPERSONATION: 'العنوان ينتحل {brand} دون أن يكون له.',
    MANY_REDIRECTS: 'فتحه مرّ عبر {count} عمليات إعادة توجيه.',
    CROSS_DOMAIN_REDIRECT: 'أعاد التوجيه إلى نطاق آخر ({count} عمليات إعادة توجيه).',
    NO_HTTPS: 'الموقع لا يستخدم HTTPS، لذا الاتصال غير مشفّر.',
    PAGE_PASSWORD_FIELD: 'الصفحة تطلب كلمة مرور.',
    PAGE_CARD_FIELD: 'الصفحة تطلب بيانات بطاقة.',
    PAGE_CROSS_ORIGIN_FORM: 'الصفحة ترسل ما تكتبه إلى نطاق آخر.',
    PAGE_UNREACHABLE: 'تعذّر فتح الصفحة، لذا لم يُفحص محتواها.',
    NO_SIGNALS: 'لم يجد أي من الفحوص مشكلة.',
    URL_INVALID: 'هذا ليس عنوان ويب صالحاً.',
  },
  fr: {
    LISTED_BLOCKLIST: 'Cette adresse figure sur une liste publique de domaines malveillants connus ({source}).',
    DNS_NO_RECORD: "Le nom de domaine ne se résout pas, donc rien n'a pu être ouvert.",
    DOMAIN_AGE_NEW: 'Le domaine a été enregistré il y a {days} jours.',
    DOMAIN_AGE_YOUNG: 'Le domaine a été enregistré il y a {days} jours, ce qui est récent.',
    DOMAIN_AGE_UNKNOWN: 'Le registre n\'a pas renvoyé de date d\'enregistrement.',
    BRAND_IMPERSONATION: 'L\'adresse imite {brand} sans lui appartenir.',
    MANY_REDIRECTS: 'L\'ouverture est passée par {count} redirections.',
    CROSS_DOMAIN_REDIRECT: 'Elle a redirigé vers un autre domaine ({count} redirections).',
    NO_HTTPS: 'Le site n\'utilise pas HTTPS, la connexion n\'est donc pas chiffrée.',
    PAGE_PASSWORD_FIELD: 'La page demande un mot de passe.',
    PAGE_CARD_FIELD: 'La page demande des données de carte.',
    PAGE_CROSS_ORIGIN_FORM: 'La page envoie ce que vous saisissez vers un autre domaine.',
    PAGE_UNREACHABLE: 'La page n\'a pas pu être ouverte, son contenu n\'a donc pas été vérifié.',
    NO_SIGNALS: 'Aucune des vérifications n\'a trouvé de problème.',
    URL_INVALID: 'Ce n\'est pas une adresse web valide.',
  },
  es: {
    LISTED_BLOCKLIST: 'Esta dirección está en una lista pública de dominios maliciosos conocidos ({source}).',
    DNS_NO_RECORD: 'El nombre de dominio no resuelve, así que no se pudo abrir nada.',
    DOMAIN_AGE_NEW: 'El dominio se registró hace {days} días.',
    DOMAIN_AGE_YOUNG: 'El dominio se registró hace {days} días, lo cual es reciente.',
    DOMAIN_AGE_UNKNOWN: 'El registro no devolvió una fecha de registro.',
    BRAND_IMPERSONATION: 'La dirección imita a {brand} sin pertenecerle.',
    MANY_REDIRECTS: 'Al abrirlo pasó por {count} redirecciones.',
    CROSS_DOMAIN_REDIRECT: 'Redirigió a otro dominio ({count} redirecciones).',
    NO_HTTPS: 'El sitio no usa HTTPS, así que la conexión no está cifrada.',
    PAGE_PASSWORD_FIELD: 'La página pide una contraseña.',
    PAGE_CARD_FIELD: 'La página pide datos de tarjeta.',
    PAGE_CROSS_ORIGIN_FORM: 'La página envía lo que escribes a otro dominio.',
    PAGE_UNREACHABLE: 'No se pudo abrir la página, así que no se revisó su contenido.',
    NO_SIGNALS: 'Ninguna de las comprobaciones encontró un problema.',
    URL_INVALID: 'Esa no es una dirección web válida.',
  },
  de: {
    LISTED_BLOCKLIST: 'Diese Adresse steht auf einer öffentlichen Liste bekannter bösartiger Domains ({source}).',
    DNS_NO_RECORD: 'Der Domainname löst nicht auf, es konnte nichts geöffnet werden.',
    DOMAIN_AGE_NEW: 'Die Domain wurde vor {days} Tagen registriert.',
    DOMAIN_AGE_YOUNG: 'Die Domain wurde vor {days} Tagen registriert, das ist neu.',
    DOMAIN_AGE_UNKNOWN: 'Die Registry hat kein Registrierungsdatum zurückgegeben.',
    BRAND_IMPERSONATION: 'Die Adresse imitiert {brand}, gehört aber nicht dazu.',
    MANY_REDIRECTS: 'Beim Öffnen liefen {count} Weiterleitungen.',
    CROSS_DOMAIN_REDIRECT: 'Sie leitete auf eine andere Domain weiter ({count} Weiterleitungen).',
    NO_HTTPS: 'Die Seite nutzt kein HTTPS, die Verbindung ist also nicht verschlüsselt.',
    PAGE_PASSWORD_FIELD: 'Die Seite fragt nach einem Passwort.',
    PAGE_CARD_FIELD: 'Die Seite fragt nach Kartendaten.',
    PAGE_CROSS_ORIGIN_FORM: 'Die Seite sendet Ihre Eingaben an eine andere Domain.',
    PAGE_UNREACHABLE: 'Die Seite ließ sich nicht öffnen, ihr Inhalt wurde also nicht geprüft.',
    NO_SIGNALS: 'Keine der Prüfungen hat ein Problem gefunden.',
    URL_INVALID: 'Das ist keine gültige Webadresse.',
  },
  nl: {
    LISTED_BLOCKLIST: 'Dit adres staat op een openbare lijst van bekende kwaadaardige domeinen ({source}).',
    DNS_NO_RECORD: 'De domeinnaam lost niet op, er kon niets worden geopend.',
    DOMAIN_AGE_NEW: 'Het domein is {days} dagen geleden geregistreerd.',
    DOMAIN_AGE_YOUNG: 'Het domein is {days} dagen geleden geregistreerd, dat is recent.',
    DOMAIN_AGE_UNKNOWN: 'Het register gaf geen registratiedatum terug.',
    BRAND_IMPERSONATION: 'Het adres doet zich voor als {brand} zonder erbij te horen.',
    MANY_REDIRECTS: 'Bij het openen gingen er {count} doorverwijzingen aan vooraf.',
    CROSS_DOMAIN_REDIRECT: 'Het stuurde door naar een ander domein ({count} doorverwijzingen).',
    NO_HTTPS: 'De site gebruikt geen HTTPS, dus de verbinding is niet versleuteld.',
    PAGE_PASSWORD_FIELD: 'De pagina vraagt om een wachtwoord.',
    PAGE_CARD_FIELD: 'De pagina vraagt om kaartgegevens.',
    PAGE_CROSS_ORIGIN_FORM: 'De pagina stuurt wat je typt naar een ander domein.',
    PAGE_UNREACHABLE: 'De pagina kon niet worden geopend, dus de inhoud is niet gecontroleerd.',
    NO_SIGNALS: 'Geen van de controles vond een probleem.',
    URL_INVALID: 'Dat is geen geldig webadres.',
  },
};

const SEVERITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, info: 3 };

export function resolveLanguage(language: string): Lang {
  return LANG_BY_NAME[language] ?? (language in TEMPLATES ? (language as Lang) : 'en');
}

function fill(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    key in params ? String(params[key]) : match
  );
}

export function renderReasons(signals: ScanSignal[] | undefined, language: string, limit = 3): string[] {
  if (!Array.isArray(signals) || signals.length === 0) return [];
  const lang = resolveLanguage(language);
  const templates = TEMPLATES[lang];
  return [...signals]
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 4) - (SEVERITY_ORDER[b.severity] ?? 4))
    .filter((signal) => templates[signal.code])
    .map((signal) => fill(templates[signal.code], signal.params))
    .slice(0, limit);
}

// scan_history stores the codes from the scan as text, e.g.
// LISTED_BLOCKLIST {"source":"openphish"}; DOMAIN_AGE_NEW {"days":2}
// Older rows hold a sentence from the previous pipeline instead; those are
// returned unchanged rather than guessed at.
export function renderStoredExplanation(text: string | null | undefined, language: string, limit = 4): string {
  if (!text || !text.trim()) return '';
  if (text.trim() === 'NO_SIGNALS') return renderReasons([{ code: 'NO_SIGNALS', severity: 'info' }], language)[0] ?? '';
  const signals: ScanSignal[] = [];
  for (const part of text.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const space = trimmed.indexOf(' ');
    const code = (space === -1 ? trimmed : trimmed.slice(0, space)).trim();
    let params: Record<string, string | number> | undefined;
    if (space !== -1) {
      try {
        params = JSON.parse(trimmed.slice(space + 1));
      } catch {
        params = undefined;
      }
    }
    signals.push({ code, severity: 'medium', params });
  }
  const rendered = renderReasons(signals, language, limit);
  return rendered.length ? rendered.join(' ') : text.trim();
}
