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
    CONTENT_BRAND_TITLE: 'The page title says {brand}. The site does not belong to them.',
    CONTENT_FREE_HOST: 'This site runs on free hosting ({host}).',
    CONTENT_FREE_HOST_CREDENTIALS: 'This site runs on free hosting ({host}) and asks for a password.',
    CONTENT_SCAM_PHRASES: 'The page uses phrases that scams use ({phrase}).',
    CONTENT_URGENCY_DEMAND: 'The page pushes you to act immediately.',
    CONTENT_HIDDEN_EMBED: 'The page hides a form or a frame.',
    CONTENT_OFFSITE_PAYMENT: 'Payment goes to a personal account, not a shop.',
    PROOF_SEED_PHRASE: 'It asks for your seed phrase. No legitimate service ever does.',
    PROOF_CARD_PIN: 'It asks for your card PIN. Banks do not ask for a PIN online.',
    PROOF_GIFT_CARD_PAYMENT: 'It asks to be paid with a gift card code.',
    PROOF_REMOTE_INSTALL: 'It asks you to install remote-access software.',
    PROOF_CRYPTO_PAYMENT: 'It asks for crypto to be sent to the address it shows.',
    CONTENT_FORM_OFFSITE_BRAND: 'The form on this page sends what you type to {host}, which is neither this site nor the brand it names.',
    CONTENT_FORM_OFFSITE: 'The form on this page sends what you type to {host}, a different site.',
    HTTPS_DOWNGRADE: 'Opening it went from an encrypted connection to an unencrypted one on the same site.',
    HTTPS_DOWNGRADE_OFFSITE: 'Opening it went from an encrypted connection to an unencrypted one on {host}.',
    OWNED_DOMAIN_NOT_READ: 'This is the brand’s own domain. The page could not be read today, and the ownership is the evidence.',
    CERT_AGE_NEW: 'The security certificate for this site was issued {days} days ago ({issuer}).',
    REDIRECT_THROUGH_SHORTENER: 'Opening it went through a link shortener ({host}), which hides where it leads.',
    REDIRECT_TO_FREE_HOST: 'It redirects to a site on free hosting ({host}).',
    HOSTING_DISPOSABLE: 'The domain’s nameservers belong to a free or throwaway provider ({nameserver}).',
    NEW_AND_IMITATING: 'It is new and it imitates a brand, which is the shape of a scam rather than a new business.',
    CONTENT_WALLET_DEPOSIT: 'The page asks for crypto to be sent to a wallet address ({chain}), and offers a return or a countdown.',
    CONTENT_TECH_SUPPORT: 'The page pairs a phone number with remote-access software ({tool}), the shape of a tech-support scam.',
    WALLET_ADDRESS_FORMAT: 'That is a wallet address on {chain}.',
    WALLET_NO_REPUTATION: 'We hold no list of known scam wallets, so we cannot say whether this address has been used in one.',
    MSG_CREDENTIAL_ASK: 'The message asks for a password, a code or your account details.',
    MSG_OTP_ASK: 'The message asks for a code that arrived by SMS. A bank never asks for one.',
    MSG_SECRECY: 'It tells you not to tell anyone, which is how a scam keeps the person quiet.',
    MSG_INSTITUTION_CLAIM: 'It says it comes from a bank or a company.',
    MSG_PAYMENT_ASK: 'The message asks for a payment.',
    MSG_ACCOUNT_THREAT: 'The message threatens that your account will be closed or suspended.',
    MSG_PRIZE: 'The message says you have won something.',
    MSG_URGENCY: 'The message puts a deadline on you.',
    MSG_IMPERSONATION: 'The message claims to be from a company or a service.',
    MSG_SHORTENER: 'The link in the message is shortened, so you cannot see where it goes.',
    MSG_LINK: 'The message contains a link.',
    PHONE_OFFICIAL_CHANNEL: 'The number {number} in the message is {purpose} for {institution}. That does not prove the message came from them, so call the number you already know.',
    PHONE_NOT_IN_REGISTRY: 'We hold no registry entry for the number {number} in this message.',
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
    PAGE_LOGIN_WALL: 'The page is a sign-in, a bot check or a script-only shell, so its content could not be read.',
    FILE_NOT_READ: 'This link opens a {kind} file rather than a page. Its contents were not read.',
    FILE_HOST_UNKNOWN: 'We hold nothing on the host serving this file ({host}), so the file itself is unchecked.',
    WRAPPED_LINK_UNREACHABLE: 'This link goes through {wrapper} to {destination}, and that destination could not be opened.',
    FEED_HIT_NOT_CHECKED: 'This address is on a public list of known bad domains, and the page could not be opened where it was stored, so it could not be checked.',
    NO_SIGNALS: 'None of the checks found a problem.',
    URL_INVALID: 'That is not a valid web address.',
  },
  ar: {
    LISTED_BLOCKLIST: 'هذا العنوان مدرج في قائمة عامة للنطاقات الضارة المعروفة (⁨{source}⁩).',
    CONTENT_BRAND_TITLE: 'عنوان الصفحة يذكر ⁨{brand}⁩ لكن الموقع ليس تابعاً لها.',
    CONTENT_FREE_HOST: 'هذا الموقع يعمل على استضافة مجانية (⁨{host}⁩).',
    CONTENT_FREE_HOST_CREDENTIALS: 'هذا الموقع يعمل على استضافة مجانية (⁨{host}⁩) ويطلب كلمة المرور.',
    CONTENT_SCAM_PHRASES: 'الصفحة تستخدم عبارات احتيال (⁨{phrase}⁩).',
    CONTENT_URGENCY_DEMAND: 'الصفحة تضغط عليك للتصرف بسرعة.',
    CONTENT_HIDDEN_EMBED: 'الصفحة تخفي نموذجاً أو إطاراً.',
    CONTENT_OFFSITE_PAYMENT: 'المال يُحوَّل إلى حساب شخصي، لا إلى متجر.',
    PROOF_SEED_PHRASE: 'يطلب منك عبارة الاسترجاع. لا خدمة مشروعة تطلبها.',
    PROOF_CARD_PIN: 'يطلب الرمز السري للبطاقة. البنوك لا تطلبه عبر الإنترنت.',
    PROOF_GIFT_CARD_PAYMENT: 'يطلب الدفع برمز بطاقة هدايا.',
    PROOF_REMOTE_INSTALL: 'يطلب منك تثبيت برنامج تحكم عن بُعد.',
    PROOF_CRYPTO_PAYMENT: 'يطلب إرسال عملة رقمية إلى العنوان المعروض.',
    CONTENT_FORM_OFFSITE_BRAND: 'النموذج في هذه الصفحة يرسل ما تكتبه إلى ⁨{host}⁩ وهو ليس هذا الموقع ولا العلامة المذكورة.',
    CONTENT_FORM_OFFSITE: 'النموذج في هذه الصفحة يرسل ما تكتبه إلى ⁨{host}⁩ وهو موقع آخر.',
    HTTPS_DOWNGRADE: 'عند فتحه، انتقل الاتصال من مشفر إلى غير مشفر في الموقع نفسه.',
    HTTPS_DOWNGRADE_OFFSITE: 'عند فتحه، انتقل الاتصال من مشفر إلى غير مشفر في ⁨{host}⁩.',
    OWNED_DOMAIN_NOT_READ: 'هذا نطاق تابع للعلامة نفسها. تعذر قراءة الصفحة اليوم، والملكية هي الدليل.',
    CERT_AGE_NEW: 'شهادة الأمان لهذا الموقع صدرت منذ ⁨{days}⁩ أيام (⁨{issuer}⁩).',
    REDIRECT_THROUGH_SHORTENER: 'عند فتحه مرّ عبر مختصر روابط (⁨{host}⁩)، وهذا يخفي وجهته.',
    REDIRECT_TO_FREE_HOST: 'يحوّل إلى موقع على استضافة مجانية (⁨{host}⁩).',
    HOSTING_DISPOSABLE: 'خوادم الأسماء للنطاق تابعة لمزود مجاني أو مؤقت (⁨{nameserver}⁩).',
    NEW_AND_IMITATING: 'جديد ويقلّد علامة، وهذا شكل الاحتيال لا شركة جديدة.',
    CONTENT_WALLET_DEPOSIT: 'الصفحة تطلب إرسال عملة رقمية إلى عنوان محفظة (⁨{chain}⁩)، وتعرض ربحاً أو عداً تنازلياً.',
    CONTENT_TECH_SUPPORT: 'الصفحة تجمع رقم هاتف مع برنامج تحكم عن بُعد (⁨{tool}⁩)، وهذا شكل احتيال الدعم التقني.',
    WALLET_ADDRESS_FORMAT: 'هذا عنوان محفظة على ⁨{chain}⁩.',
    WALLET_NO_REPUTATION: 'لا نملك قائمة بالمحافظ المعروفة بالاحتيال، لذلك لا يمكن القول إن هذا العنوان استُخدم في احتيال.',
    MSG_CREDENTIAL_ASK: 'الرسالة تطلب كلمة المرور أو رمزاً أو معلومات الحساب.',
    MSG_OTP_ASK: 'الرسالة تطلب رمزاً وصلك في رسالة نصية. البنك لا يطلب ذلك أبداً.',
    MSG_SECRECY: 'تطلب منك ألا تخبر أحداً، وهكذا يمنع المحتال الضحية من الكلام.',
    MSG_INSTITUTION_CLAIM: 'تقول إنها من بنك أو شركة.',
    MSG_PAYMENT_ASK: 'الرسالة تطلب مالاً.',
    MSG_ACCOUNT_THREAT: 'الرسالة تهدد بأن حسابك سيُغلق أو يُوقف.',
    MSG_PRIZE: 'الرسالة تقول إنك ربحت شيئاً.',
    MSG_URGENCY: 'الرسالة تحدد لك وقتاً ضيقاً.',
    MSG_IMPERSONATION: 'الرسالة تقول إنها من شركة أو خدمة.',
    MSG_SHORTENER: 'الرابط في الرسالة مختصر، فلا ترى وجهته.',
    MSG_LINK: 'الرسالة تحتوي على رابط.',
    PHONE_OFFICIAL_CHANNEL: 'الرقم ⁨{number}⁩ مكتوب في الرسالة، وهو {purpose} لدى {institution}. لكن هذا لا يثبت أن الرسالة منهم، اتصل بالرقم الذي تعرفه.',
    PHONE_NOT_IN_REGISTRY: 'الرقم ⁨{number}⁩ المذكور في الرسالة غير موجود في سجلنا.',
    DNS_NO_RECORD: 'اسم النطاق لا يُحلَّل، لذلك تعذر فتح الموقع.',
    DOMAIN_AGE_NEW: 'النطاق مسجل منذ ⁨{days}⁩ أيام.',
    DOMAIN_AGE_YOUNG: 'النطاق مسجل منذ ⁨{days}⁩ أيام، وهذا قريب.',
    DOMAIN_AGE_UNKNOWN: 'السجل لم يُرجع تاريخ التسجيل.',
    BRAND_IMPERSONATION: 'العنوان يذكر ⁨{brand}⁩ لكن النطاق ليس تابعاً لها.',
    MANY_REDIRECTS: 'عند فتحه مرّ عبر ⁨{count}⁩ تحويلات.',
    CROSS_DOMAIN_REDIRECT: 'حوّل إلى نطاق آخر (⁨{count}⁩ تحويلات).',
    NO_HTTPS: 'الموقع لا يستخدم HTTPS، أي أن الاتصال غير مشفر.',
    PAGE_PASSWORD_FIELD: 'الصفحة تطلب كلمة المرور.',
    PAGE_CARD_FIELD: 'الصفحة تطلب بيانات البطاقة.',
    PAGE_CROSS_ORIGIN_FORM: 'الصفحة ترسل ما تكتبه إلى نطاق آخر.',
    PAGE_UNREACHABLE: 'تعذر فتح الصفحة، لذلك لم يُقرأ محتواها.',
    PAGE_LOGIN_WALL: 'الصفحة صفحة دخول أو تحقق أو هيكل برمجي فقط، لذلك تعذر قراءة محتواها.',
    FILE_NOT_READ: 'هذا الرابط يفتح ملف ⁨{kind}⁩ لا صفحة. لم يُقرأ محتواه.',
    FILE_HOST_UNKNOWN: 'لا نملك معلومات عن مستضيف هذا الملف (⁨{host}⁩)، لذلك لم يُفحص الملف.',
    WRAPPED_LINK_UNREACHABLE: 'هذا الرابط يمر عبر ⁨{wrapper}⁩ إلى ⁨{destination}⁩، وتعذر فتح الوجهة.',
    FEED_HIT_NOT_CHECKED: 'هذا العنوان مدرج في قائمة عامة للنطاقات الضارة، وتعذر فتح الصفحة حيث كانت محفوظة، لذلك لم تُفحص.',
    NO_SIGNALS: 'لم يجد أي فحص مشكلة.',
    URL_INVALID: 'هذا ليس عنوان ويب صحيحاً.',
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
    PAGE_LOGIN_WALL: 'La page est un écran de connexion, de vérification ou une coquille sans contenu lisible, son contenu n\'a donc pas pu être lu.',
    FILE_NOT_READ: 'Ce lien ouvre un fichier {kind}, pas une page. Son contenu n\'a pas été lu.',
    FILE_HOST_UNKNOWN: 'Nous n\'avons rien sur l\'hébergeur de ce fichier ({host}), le fichier n\'est donc pas vérifié.',
    WRAPPED_LINK_UNREACHABLE: 'Ce lien passe par {wrapper} vers {destination}, et cette destination n\'a pas pu être ouverte.',
    FEED_HIT_NOT_CHECKED: 'Cette adresse figure sur une liste publique de domaines dangereux, et la page n\'a pas pu être ouverte là où elle était enregistrée, elle n\'a donc pas pu être vérifiée.',
    NO_SIGNALS: 'Aucune des vérifications n\'a trouvé de problème.',
    PHONE_OFFICIAL_CHANNEL: "Le numéro {number} du message est {purpose} de {institution}. Cela ne prouve pas que le message vient d'eux : appelez le numéro que vous connaissez déjà.",
    PHONE_NOT_IN_REGISTRY: "Nous n'avons aucune entrée de registre pour le numéro {number} de ce message.", 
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
    PAGE_LOGIN_WALL: 'La página es una pantalla de inicio de sesión, de verificación o un armazón sin contenido legible, así que no se pudo leer su contenido.',
    FILE_NOT_READ: 'Este enlace abre un archivo {kind}, no una página. No se leyó su contenido.',
    FILE_HOST_UNKNOWN: 'No tenemos nada sobre el servidor de este archivo ({host}), así que el archivo no está revisado.',
    WRAPPED_LINK_UNREACHABLE: 'Este enlace pasa por {wrapper} hacia {destination}, y ese destino no se pudo abrir.',
    FEED_HIT_NOT_CHECKED: 'Esta dirección está en una lista pública de dominios peligrosos, y la página no se pudo abrir donde estaba guardada, así que no se pudo revisar.',
    NO_SIGNALS: 'Ninguna de las comprobaciones encontró un problema.',
    PHONE_OFFICIAL_CHANNEL: 'El número {number} del mensaje es {purpose} de {institution}. Eso no prueba que el mensaje venga de ellos: llama al número que ya conoces.',
    PHONE_NOT_IN_REGISTRY: 'No tenemos ninguna entrada de registro para el número {number} de este mensaje.',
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
    PAGE_LOGIN_WALL: 'Die Seite ist eine Anmelde- oder Prüfseite oder eine Hülle ohne lesbaren Inhalt, ihr Inhalt konnte also nicht gelesen werden.',
    FILE_NOT_READ: 'Dieser Link öffnet eine {kind}-Datei, keine Seite. Ihr Inhalt wurde nicht gelesen.',
    FILE_HOST_UNKNOWN: 'Wir haben nichts über den Host dieser Datei ({host}), die Datei ist also ungeprüft.',
    WRAPPED_LINK_UNREACHABLE: 'Dieser Link führt über {wrapper} zu {destination}, und dieses Ziel ließ sich nicht öffnen.',
    FEED_HIT_NOT_CHECKED: 'Diese Adresse steht auf einer öffentlichen Liste bekannter schlechter Domains, und die Seite ließ sich dort nicht öffnen, sie ist also ungeprüft.',
    NO_SIGNALS: 'Keine der Prüfungen hat ein Problem gefunden.',
    PHONE_OFFICIAL_CHANNEL: 'Die Nummer {number} aus der Nachricht ist {purpose} von {institution}. Das beweist nicht, dass die Nachricht von dort kommt: Rufen Sie die Nummer an, die Sie schon kennen.',
    PHONE_NOT_IN_REGISTRY: 'Für die Nummer {number} aus dieser Nachricht haben wir keinen Registereintrag.',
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
    PAGE_LOGIN_WALL: 'De pagina is een inlog- of controlescherm of een omhulsel zonder leesbare inhoud, dus de inhoud kon niet worden gelezen.',
    FILE_NOT_READ: 'Deze link opent een {kind}-bestand, geen pagina. De inhoud is niet gelezen.',
    FILE_HOST_UNKNOWN: 'Wij hebben niets over de host van dit bestand ({host}), dus het bestand is niet gecontroleerd.',
    WRAPPED_LINK_UNREACHABLE: 'Deze link gaat via {wrapper} naar {destination}, en die bestemming kon niet worden geopend.',
    FEED_HIT_NOT_CHECKED: 'Dit adres staat op een openbare lijst van bekende slechte domeinen, en de pagina kon daar niet worden geopend, dus hij is niet gecontroleerd.',
    NO_SIGNALS: 'Geen van de controles vond een probleem.',
    PHONE_OFFICIAL_CHANNEL: 'Het nummer {number} uit het bericht is {purpose} van {institution}. Dat bewijst niet dat het bericht van hen komt: bel het nummer dat je al kent.',
    PHONE_NOT_IN_REGISTRY: 'We hebben geen registervermelding voor het nummer {number} uit dit bericht.',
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
  // Two checks can report the same fact (a page fetched twice without HTTPS
  // says so twice). The reader gets each sentence once.
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const signal of [...signals].sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 4) - (SEVERITY_ORDER[b.severity] ?? 4))) {
    const template = templates[signal.code];
    if (!template) continue;
    const line = fill(template, signal.params);
    if (seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
    if (lines.length === limit) break;
  }
  return lines;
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
