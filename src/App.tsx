import { useState, useEffect, useCallback, useRef, FormEvent } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Loader2,
  Trash2,
  Download,
  Settings as SettingsIcon,
  Sun,
  Moon,
  Users,
  History as HistoryIcon,
  HelpCircle,
  X,
  WifiOff,
  BarChart3,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { translations, AppLanguage } from './constants/translations';
import { FamilyShield } from './components/FamilyShield';
import { SettingsView } from './components/SettingsView';
import { NotificationSystem } from './components/NotificationSystem';
import { AuthPage } from './components/AuthPage';
import { ResetPasswordPage } from './components/ResetPasswordPage';
import AuthCallbackPage from './components/AuthCallbackPage';
import supabase from './lib/supabase';
import { getAuthHeaders } from './lib/api';
import { renderReasons, renderStoredExplanation, type ScanSignal } from './lib/reasons';
import { explainScanWithTemplates } from './lib/explanations';
import { productLine } from './constants/product-line';
import { matchScam, scamLine, SCAM_SOURCE } from './lib/scam-taxonomy';
import { detectWalletDemand, firstWalletAddress } from './lib/wallet';
import { OwnerDashboard } from './components/OwnerDashboard';
import { ShareTargetPage } from './components/ShareTargetPage';
import { PENDING_SHARE_KEY } from './lib/share';
import { checkOffline, copyDateLabel, refreshOfflineCopy, storedCopy, type OfflineCopy } from './lib/offline-filter';
import { REPORT_REASONS, formatMoneyTarget, looksLikeMoneyTarget, readMoneyTarget, type MoneyTarget } from './lib/money-target';
import { moneyCopy } from './lib/money-copy';
import { formatDay, formatWhen } from './lib/when';

// ---------------------------------------------------------------------------
// Copy for the two surfaces. Six languages, same keys, no fallbacks needed.
// ---------------------------------------------------------------------------

type UiLanguage = Exclude<AppLanguage, 'Auto'>;

const COPY: Record<string, Record<string, string>> = {
  English: {
    tabScanner: 'Check',
    tabOwner: 'Owner',
    tabHistory: 'History',
    tabFamily: 'Family',
    tabSettings: 'Settings',
    title: 'Check before you trust it',
    subtitle: productLine('English'),
    placeholder: 'https://example.com or 0x742d35Cc…',
    button: 'Check',
    checking: 'Checking…',
    safe: 'Safe',
    suspicious: 'Suspicious',
    dangerous: 'Dangerous',
    unknown: 'Could not verify',
    score: 'Risk score',
    reasons: 'Why',
    nextSteps: 'What to do next',
    nextSafe: 'Nothing to do. Still check the address bar before you type a password.',
    whySafe: 'Nothing was found. The link was checked against public phishing lists, its redirects, HTTPS and what the page asks for.',
    noteLabel: 'Note',
    nextSuspicious: 'Do not enter passwords or card details. Open the site by typing the address yourself, or ask the person who sent it.',
    nextDangerous: 'Do not open it. Delete the message, and tell the person who sent it that their link is unsafe.',
    nextDangerousMessage: 'Do not reply and do not pay anything. Delete the message, and block the number it came from.',
    deleteTitle: 'Delete my account',
    deleteSentence: 'This deletes your account and everything in it: your profile, every check you have made, the reasons behind each one, your trusted contacts and your alerts. It cannot be undone.',
    deleteButton: 'Delete everything',
    deleteCancel: 'Keep my account',
    deletedTitle: 'Your account is deleted',
    deletedBody: 'Everything you had here is gone. You are signed out. If you sign up again you start with nothing.',
    nextUnknown: 'We could not check this link right now. Treat it as unsafe until you can check it again.',
    recent: 'Recent checks',
    recentEmpty: 'No links checked yet.',
    invalidUrl: 'That does not look like a site address. Try something like example.com, or paste the whole link.',
    needAuth: 'Sign in again to check links.',
    serviceDown: 'The check could not run. Try again in a moment.',
    retry: 'Try again',
    offlineHit: 'This address is in the offline copy from {date}.',
    offlineMiss: 'This address is not in the offline copy from {date}. With no connection it cannot be checked properly.',
    offlineNoCopy: 'There is no offline copy on this device yet, so this link was not checked.',
    offlineNote: 'Checked offline against a saved copy of the public blocklists. Connect to check it live.',
    offlineCopyLabel: 'Offline copy from {date}',
    exportCsv: 'Export CSV',
    clearHistory: 'Clear history',
    emptyHistory: 'Nothing checked yet.',
    help: 'How this works',
    helpBody:
      "Every link is checked against public phishing blocklists, the domain's registration date, its redirects, its HTTPS certificate, and what the page asks for. The verdict comes from those checks alone. When a check cannot run, the link is not called safe.",
  },
  French: {
    tabScanner: 'Vérifier',
    tabOwner: 'Propriétaire',
    tabHistory: 'Historique',
    tabFamily: 'Famille',
    tabSettings: 'Réglages',
    title: 'Vérifiez avant de faire confiance',
    subtitle: productLine('French'),
    placeholder: 'https://example.com or 0x742d35Cc…',
    button: 'Vérifier',
    checking: 'Vérification…',
    safe: 'Sûr',
    suspicious: 'Suspect',
    dangerous: 'Dangereux',
    unknown: 'Vérification impossible',
    score: 'Score de risque',
    reasons: 'Pourquoi',
    nextSteps: 'Que faire',
    nextSafe: "Rien à faire. Vérifiez quand même l'adresse avant de saisir un mot de passe.",
    whySafe: "Rien n'a été trouvé. Le lien a été comparé aux listes publiques d'hameçonnage, à ses redirections, à HTTPS et à ce que la page demande.",
    noteLabel: 'Remarque',
    nextSuspicious: 'Ne saisissez ni mot de passe ni carte bancaire. Ouvrez le site en tapant son adresse vous-même, ou demandez à la personne qui vous a envoyé le lien.',
    nextDangerous: "Ne l'ouvrez pas. Supprimez le message et prévenez la personne qui vous l'a envoyé.",
    nextDangerousMessage: "Ne répondez pas et n'envoyez pas d'argent. Supprimez le message et bloquez le numéro.",
    deleteTitle: 'Supprimer mon compte',
    deleteSentence: "Cela supprime votre compte et tout ce qu'il contient : votre profil, toutes vos vérifications, les raisons de chacune, vos contacts de confiance et vos alertes. C'est définitif.",
    deleteButton: 'Tout supprimer',
    deleteCancel: 'Garder mon compte',
    deletedTitle: 'Votre compte est supprimé',
    deletedBody: "Tout ce que vous aviez ici a disparu. Vous êtes déconnecté. Si vous vous inscrivez à nouveau, vous repartez de zéro.",
    nextUnknown: 'Nous ne pouvons pas vérifier ce lien maintenant. Considérez-le comme dangereux jusqu’à une nouvelle vérification.',
    recent: 'Vérifications récentes',
    recentEmpty: 'Aucun lien vérifié pour le moment.',
    invalidUrl: 'Cela ne ressemble pas à une adresse de site. Essayez par exemple example.com, ou collez le lien complet.',
    needAuth: 'Reconnectez-vous pour vérifier des liens.',
    serviceDown: 'La vérification n’a pas pu être effectuée. Réessayez dans un instant.',
    retry: 'Réessayer',
    offlineHit: 'Cette adresse figure dans la copie hors ligne du {date}.',
    offlineMiss: "Cette adresse ne figure pas dans la copie hors ligne du {date}. Sans connexion, elle ne peut pas être vérifiée correctement.",
    offlineNoCopy: "Aucune copie hors ligne n'est encore sur cet appareil, ce lien n'a donc pas été vérifié.",
    offlineNote: 'Vérifié hors ligne avec une copie enregistrée des listes publiques. Connectez-vous pour une vérification en direct.',
    offlineCopyLabel: 'Copie hors ligne du {date}',
    exportCsv: 'Exporter CSV',
    clearHistory: "Effacer l'historique",
    emptyHistory: 'Rien pour le moment.',
    help: 'Comment ça marche',
    helpBody:
      "Chaque lien est comparé à des listes publiques d'hameçonnage, à la date d'enregistrement du domaine, à ses redirections, à son certificat HTTPS et à ce que la page demande. Le verdict vient uniquement de ces vérifications. Si l'une d'elles ne peut pas s'exécuter, le lien n'est pas déclaré sûr.",
  },
  Spanish: {
    tabScanner: 'Comprobar',
    tabOwner: 'Propietario',
    tabHistory: 'Historial',
    tabFamily: 'Familia',
    tabSettings: 'Ajustes',
    title: 'Comprueba antes de confiar',
    subtitle: productLine('Spanish'),
    placeholder: 'https://example.com or 0x742d35Cc…',
    button: 'Revisar',
    checking: 'Revisando…',
    safe: 'Seguro',
    suspicious: 'Sospechoso',
    dangerous: 'Peligroso',
    unknown: 'No se pudo verificar',
    score: 'Puntuación de riesgo',
    reasons: 'Por qué',
    nextSteps: 'Qué hacer',
    nextSafe: 'Nada que hacer. Aun así revisa la dirección antes de escribir una contraseña.',
    whySafe: 'No se encontró nada. El enlace se comparó con listas públicas de phishing, sus redirecciones, HTTPS y lo que pide la página.',
    noteLabel: 'Nota',
    nextSuspicious: 'No escribas contraseñas ni datos de tarjeta. Abre el sitio escribiendo tú la dirección, o pregunta a quien te envió el enlace.',
    nextDangerous: 'No lo abras. Borra el mensaje y avisa a quien te lo envió de que su enlace no es seguro.',
    nextDangerousMessage: 'No respondas y no pagues nada. Borra el mensaje y bloquea el número.',
    deleteTitle: 'Eliminar mi cuenta',
    deleteSentence: 'Esto elimina tu cuenta y todo lo que contiene: tu perfil, todas tus comprobaciones, los motivos de cada una, tus contactos de confianza y tus alertas. No se puede deshacer.',
    deleteButton: 'Eliminar todo',
    deleteCancel: 'Mantener mi cuenta',
    deletedTitle: 'Tu cuenta está eliminada',
    deletedBody: 'Todo lo que tenías aquí ha desaparecido. Has cerrado la sesión. Si vuelves a registrarte, empiezas de cero.',
    nextUnknown: 'Ahora mismo no podemos revisar este enlace. Trátalo como peligroso hasta que puedas revisarlo otra vez.',
    recent: 'Revisiones recientes',
    recentEmpty: 'Todavía no has revisado ningún enlace.',
    invalidUrl: 'Eso no parece la dirección de un sitio. Prueba con algo como example.com, o pega el enlace completo.',
    needAuth: 'Vuelve a iniciar sesión para revisar enlaces.',
    serviceDown: 'No se pudo hacer la revisión. Inténtalo en un momento.',
    retry: 'Reintentar',
    offlineHit: 'Esta dirección está en la copia sin conexión del {date}.',
    offlineMiss: 'Esta dirección no está en la copia sin conexión del {date}. Sin conexión no se puede comprobar bien.',
    offlineNoCopy: 'Todavía no hay una copia sin conexión en este dispositivo, así que este enlace no se comprobó.',
    offlineNote: 'Comprobado sin conexión con una copia guardada de las listas públicas. Conéctate para comprobarlo en directo.',
    offlineCopyLabel: 'Copia sin conexión del {date}',
    exportCsv: 'Exportar CSV',
    clearHistory: 'Borrar historial',
    emptyHistory: 'Nada por aquí todavía.',
    help: 'Cómo funciona',
    helpBody:
      'Cada enlace se compara con listas públicas de phishing, la fecha de registro del dominio, sus redirecciones, su certificado HTTPS y lo que pide la página. El veredicto sale solo de esas comprobaciones. Si alguna no puede ejecutarse, el enlace no se da por seguro.',
  },
  German: {
    tabScanner: 'Prüfen',
    tabOwner: 'Eigentümer',
    tabHistory: 'Verlauf',
    tabFamily: 'Familie',
    tabSettings: 'Einstellungen',
    title: 'Prüfen, bevor du vertraust',
    subtitle: productLine('German'),
    placeholder: 'https://example.com or 0x742d35Cc…',
    button: 'Prüfen',
    checking: 'Wird geprüft…',
    safe: 'Sicher',
    suspicious: 'Verdächtig',
    dangerous: 'Gefährlich',
    unknown: 'Nicht prüfbar',
    score: 'Risikowert',
    reasons: 'Warum',
    nextSteps: 'Was jetzt zu tun ist',
    nextSafe: 'Nichts zu tun. Prüfe trotzdem die Adresse, bevor du ein Passwort eingibst.',
    whySafe: 'Nichts gefunden. Der Link wurde mit öffentlichen Phishing-Listen, seinen Weiterleitungen, HTTPS und dem, was die Seite abfragt, abgeglichen.',
    noteLabel: 'Hinweis',
    nextSuspicious: 'Gib keine Passwörter oder Kartendaten ein. Öffne die Seite, indem du die Adresse selbst tippst, oder frage die Person, die den Link geschickt hat.',
    nextDangerous: 'Nicht öffnen. Lösche die Nachricht und sage der Person, die sie geschickt hat, dass ihr Link unsicher ist.',
    nextDangerousMessage: 'Antworte nicht und zahle nichts. Lösche die Nachricht und blockiere die Nummer.',
    deleteTitle: 'Mein Konto löschen',
    deleteSentence: 'Das löscht dein Konto und alles darin: dein Profil, jede Prüfung, die du gemacht hast, die Gründe dahinter, deine vertrauten Kontakte und deine Hinweise. Es lässt sich nicht rückgängig machen.',
    deleteButton: 'Alles löschen',
    deleteCancel: 'Konto behalten',
    deletedTitle: 'Dein Konto ist gelöscht',
    deletedBody: 'Alles, was du hier hattest, ist weg. Du bist abgemeldet. Wenn du dich neu anmeldest, fängst du bei null an.',
    nextUnknown: 'Dieser Link lässt sich gerade nicht prüfen. Behandle ihn als unsicher, bis du ihn erneut prüfen kannst.',
    recent: 'Letzte Prüfungen',
    recentEmpty: 'Noch keine Links geprüft.',
    invalidUrl: 'Das sieht nicht nach einer Website-Adresse aus. Versuche etwas wie example.com, oder füge den ganzen Link ein.',
    needAuth: 'Melde dich erneut an, um Links zu prüfen.',
    serviceDown: 'Die Prüfung konnte nicht laufen. Versuche es gleich noch einmal.',
    retry: 'Noch einmal',
    offlineHit: 'Diese Adresse steht in der Offline-Kopie vom {date}.',
    offlineMiss: 'Diese Adresse steht nicht in der Offline-Kopie vom {date}. Ohne Verbindung lässt sie sich nicht zuverlässig prüfen.',
    offlineNoCopy: 'Auf diesem Gerät liegt noch keine Offline-Kopie, deshalb wurde dieser Link nicht geprüft.',
    offlineNote: 'Offline gegen eine gespeicherte Kopie der öffentlichen Listen geprüft. Für eine Live-Prüfung verbinden.',
    offlineCopyLabel: 'Offline-Kopie vom {date}',
    exportCsv: 'CSV exportieren',
    clearHistory: 'Verlauf löschen',
    emptyHistory: 'Noch nichts vorhanden.',
    help: 'So funktioniert es',
    helpBody:
      'Jeder Link wird mit öffentlichen Phishing-Listen, dem Registrierungsdatum der Domain, ihren Weiterleitungen, ihrem HTTPS-Zertifikat und dem, was die Seite abfragt, verglichen. Das Urteil stammt allein aus diesen Prüfungen. Lässt sich eine Prüfung nicht ausführen, gilt der Link nicht als sicher.',
  },
  Dutch: {
    tabScanner: 'Controleren',
    tabOwner: 'Eigenaar',
    tabHistory: 'Geschiedenis',
    tabFamily: 'Familie',
    tabSettings: 'Instellingen',
    title: 'Controleer voordat je vertrouwt',
    subtitle: productLine('Dutch'),
    placeholder: 'https://example.com or 0x742d35Cc…',
    button: 'Controleren',
    checking: 'Bezig met checken…',
    safe: 'Veilig',
    suspicious: 'Verdacht',
    dangerous: 'Gevaarlijk',
    unknown: 'Niet te controleren',
    score: 'Risicoscore',
    reasons: 'Waarom',
    nextSteps: 'Wat nu te doen',
    nextSafe: 'Niets te doen. Controleer toch het adres voordat je een wachtwoord intypt.',
    whySafe: 'Niets gevonden. De link is vergeleken met openbare phishinglijsten, zijn doorverwijzingen, HTTPS en wat de pagina vraagt.',
    noteLabel: 'Let op',
    nextSuspicious: 'Vul geen wachtwoorden of kaartgegevens in. Open de site door het adres zelf te typen, of vraag het aan wie de link stuurde.',
    nextDangerous: 'Open hem niet. Verwijder het bericht en zeg tegen de afzender dat de link onveilig is.',
    nextDangerousMessage: 'Antwoord niet en betaal niets. Verwijder het bericht en blokkeer het nummer.',
    deleteTitle: 'Mijn account verwijderen',
    deleteSentence: 'Dit verwijdert je account en alles erin: je profiel, elke controle die je hebt gedaan, de redenen erachter, je vertrouwde contacten en je meldingen. Het kan niet ongedaan worden gemaakt.',
    deleteButton: 'Alles verwijderen',
    deleteCancel: 'Mijn account houden',
    deletedTitle: 'Je account is verwijderd',
    deletedBody: 'Alles wat je hier had is weg. Je bent uitgelogd. Als je je opnieuw aanmeldt, begin je met niets.',
    nextUnknown: 'We kunnen deze link nu niet checken. Behandel hem als onveilig tot je hem opnieuw kunt checken.',
    recent: 'Recente checks',
    recentEmpty: 'Nog geen links gecheckt.',
    invalidUrl: 'Dat lijkt geen websiteadres. Probeer iets als example.com, of plak de hele link.',
    needAuth: 'Log opnieuw in om links te checken.',
    serviceDown: 'De check kon niet worden uitgevoerd. Probeer het zo opnieuw.',
    offlineHit: 'Dit adres staat in de offlinekopie van {date}.',
    offlineMiss: 'Dit adres staat niet in de offlinekopie van {date}. Zonder verbinding kan het niet goed worden gecontroleerd.',
    offlineNoCopy: 'Er staat nog geen offlinekopie op dit apparaat, dus deze link is niet gecontroleerd.',
    offlineNote: 'Offline gecontroleerd tegen een bewaarde kopie van de openbare lijsten. Maak verbinding voor een live controle.',
    offlineCopyLabel: 'Offlinekopie van {date}',
    exportCsv: 'CSV exporteren',
    clearHistory: 'Geschiedenis wissen',
    emptyHistory: 'Nog niets hier.',
    help: 'Hoe dit werkt',
    helpBody:
      'Elke link wordt vergeleken met openbare phishinglijsten, de registratiedatum van het domein, de doorverwijzingen, het HTTPS-certificaat en wat de pagina vraagt. Het oordeel komt alleen uit die controles. Kan een controle niet lopen, dan geldt de link niet als veilig.',
  },
  // Darija, in Arabic script. The product is built for Moroccan families, so
  // this is the first language it should read well in, not the last.
  Arabic: {
    tabScanner: 'فحص',
    tabOwner: 'المالك',
    tabHistory: 'السجل',
    tabFamily: 'العائلة',
    tabSettings: 'الإعدادات',
    title: 'تحقق قبل أن تثق',
    subtitle: productLine('Arabic'),
    placeholder: 'https://example.com أو 0x742d35Cc…',
    button: 'تحقق',
    checking: 'جارٍ التحقق…',
    safe: 'سالم',
    suspicious: 'مشبوه',
    dangerous: 'خطر',
    unknown: 'تعذر التحقق',
    score: 'درجة الخطر',
    reasons: 'السبب',
    nextSteps: 'ما العمل الآن',
    nextSafe: 'لا شيء عليك فعله. لكن اقرأ العنوان جيداً قبل أن تكتب أي كلمة مرور.',
    whySafe: 'لم نجد شيئاً. قارنّا الرابط بقوائم الاحتيال العامة، وتحويلاته، وHTTPS، وما تطلبه الصفحة.',
    noteLabel: 'ملاحظة',
    nextSuspicious: 'لا تُدخل كلمات المرور ولا معلومات البنك. افتح الموقع بالعنوان الذي تعرفه، أو اسأل من أرسل لك الرابط.',
    nextDangerous: 'لا تفتحه. احذف الرسالة، وأخبر المُرسل أن رابطه غير آمن.',
    nextDangerousMessage: 'لا تُجب ولا ترسل مالاً. احذف الرسالة، واحظر الرقم الذي أتت منه.',
    deleteTitle: 'حذف حسابي',
    deleteSentence: 'سيُحذف حسابك وكل ما فيه: ملفك، وكل فحص قمت به، وأسبابه، وجهات الاتصال الموثوقة، وتنبيهاتك. لا يمكن استرجاعه.',
    deleteButton: 'احذف كل شيء',
    deleteCancel: 'أبقِ حسابي',
    deletedTitle: 'تم حذف الحساب',
    deletedBody: 'ذهب كل ما كان هنا. أُغلق حسابك. إذا سجلت من جديد تبدأ من الصفر.',
    nextUnknown: 'تعامل مع هذا الرابط بحذر حتى تتمكن من التحقق منه مرة أخرى.',
    recent: 'آخر التحققات',
    recentEmpty: 'لم يُفحص أي رابط بعد.',
    invalidUrl: 'هذا لا يبدو عنوان موقع. جرّب شيئاً مثل example.com، أو الصق الرابط كاملاً.',
    needAuth: 'سجّل الدخول من جديد لفحص الروابط.',
    serviceDown: 'تعذر إجراء الفحص. أعد المحاولة بعد قليل.',
    offlineHit: 'هذا العنوان موجود في النسخة دون إنترنت من {date}.',
    offlineMiss: 'هذا العنوان غير موجود في النسخة دون إنترنت من {date}. دون اتصال لا يمكن التحقق منه جيداً.',
    offlineNoCopy: 'لا توجد نسخة دون إنترنت على هذا الجهاز، لذلك لم يُفحص هذا الرابط.',
    offlineNote: 'فحص دون إنترنت على نسخة محفوظة من القوائم العامة. اتصل بالإنترنت للفحص المباشر.',
    offlineCopyLabel: 'نسخة دون إنترنت من {date}',
    exportCsv: 'تصدير CSV',
    clearHistory: 'حذف السجل',
    emptyHistory: 'لا شيء بعد.',
    help: 'كيف يعمل',
    helpBody:
      'يُقارن كل رابط بقوائم الاحتيال العامة، وتاريخ تسجيل النطاق، وتحويلاته، وشهادة HTTPS، وما تطلبه الصفحة. الحكم يأتي من هذه الفحوصات وحدها. إذا تعذر فحص، لا يُعدّ الرابط آمناً.',
  },
};

// The verdict sentence. One line, in the person's own language, that says what
// the verdict means and what not to do about it. It sits beside the verdict
// word, so the verdict is never carried by the colour of a chip alone.
const VERDICT_LINE: Record<string, { safe: string; dangerous: string; unknown: string }> = {
  English: {
    dangerous: 'This link shows signs of a scam. Do not enter any information and do not send money.',
    safe: 'The checks that ran found no known warning sign. Stay careful with any sudden request.',
    unknown: 'We could not verify this link. Do not enter personal or banking information.',
  },
  Arabic: {
    dangerous: 'هذا الرابط فيه علامات احتيال. لا تُدخل أي معلومات ولا ترسل مالاً.',
    safe: 'الفحوصات التي جرت لم تجد أي علامة خطر معروفة. ابق حذراً من أي طلب مفاجئ.',
    unknown: 'تعذر التحقق من هذا الرابط. لا تُدخل معلومات شخصية أو بنكية.',
  },
  French: {
    dangerous: "Ce lien présente des signes d'arnaque. Ne saisissez aucune information et n'envoyez pas d'argent.",
    safe: "Les vérifications effectuées n'ont trouvé aucun signe d'alerte connu. Restez prudent face à toute demande soudaine.",
    unknown: "Nous n'avons pas pu vérifier ce lien. Ne saisissez aucune information personnelle ou bancaire.",
  },
  Spanish: {
    dangerous: 'Este enlace tiene señales de estafa. No introduzcas información ni envíes dinero.',
    safe: 'Las comprobaciones realizadas no encontraron ninguna señal de peligro conocida. Sigue con cuidado ante cualquier petición repentina.',
    unknown: 'No pudimos verificar este enlace. No introduzcas datos personales ni bancarios.',
  },
  German: {
    dangerous: 'Dieser Link zeigt Anzeichen eines Betrugs. Gib keine Daten ein und schicke kein Geld.',
    safe: 'Die durchgeführten Prüfungen fanden kein bekanntes Warnzeichen. Bleib vorsichtig bei jeder plötzlichen Aufforderung.',
    unknown: 'Wir konnten diesen Link nicht prüfen. Gib keine persönlichen oder Bankdaten ein.',
  },
  Dutch: {
    dangerous: 'Deze link vertoont tekenen van oplichting. Vul geen gegevens in en stuur geen geld.',
    safe: 'De uitgevoerde controles vonden geen bekend waarschuwingssignaal. Blijf voorzichtig bij elk plotseling verzoek.',
    unknown: 'We konden deze link niet controleren. Vul geen persoonlijke of bankgegevens in.',
  },
};

// The two fields, in the order they are read: the message first, the link
// second. Most people meet a scam as a message that carries a link, and the
// message is what they have in their hand.
const INPUT_COPY: Record<string, { messageLabel: string; messagePlaceholder: string; linkLabel: string; both: string }> = {
  English: {
    messageLabel: 'The message',
    messagePlaceholder: 'Paste the whole message as it arrived, from SMS, WhatsApp or email',
    linkLabel: 'The link',
    both: 'Both are filled in, so the message is checked, and the link inside it.',
  },
  Arabic: {
    messageLabel: 'الرسالة',
    messagePlaceholder: 'الصق الرسالة كاملة كما وصلت، من SMS أو WhatsApp أو البريد',
    linkLabel: 'الرابط',
    both: 'الاثنان مملوءان، لذلك نفحص الرسالة والرابط الذي فيها.',
  },
  French: {
    messageLabel: 'Le message',
    messagePlaceholder: 'Collez le message entier tel qu’il est arrivé, par SMS, WhatsApp ou e-mail',
    linkLabel: 'Le lien',
    both: 'Les deux sont remplis : c’est le message qui est vérifié, et le lien qu’il contient.',
  },
  Spanish: {
    messageLabel: 'El mensaje',
    messagePlaceholder: 'Pega el mensaje completo tal como llegó, de SMS, WhatsApp o correo',
    linkLabel: 'El enlace',
    both: 'Los dos están rellenos: se revisa el mensaje y el enlace que contiene.',
  },
  German: {
    messageLabel: 'Die Nachricht',
    messagePlaceholder: 'Füge die ganze Nachricht ein, so wie sie kam, aus SMS, WhatsApp oder E-Mail',
    linkLabel: 'Der Link',
    both: 'Beides ist ausgefüllt: geprüft wird die Nachricht und der Link darin.',
  },
  Dutch: {
    messageLabel: 'Het bericht',
    messagePlaceholder: 'Plak het hele bericht zoals het aankwam, uit sms, WhatsApp of e-mail',
    linkLabel: 'De link',
    both: 'Beide zijn ingevuld: het bericht wordt gecontroleerd, en de link erin.',
  },
};

// The most common "could not verify" there is: a domain that no longer exists.
// The server answers with a code, and the sentence is written here, so the line
// under the verdict is in the reader's language rather than the API's.
const DEAD_DOMAIN: Record<string, string> = {
  English:
    'That domain does not resolve to any address. A site that has been taken down cannot be checked, and a scam domain disappearing is itself a sign the scam was real.',
  Arabic:
    'هذا النطاق لا يُحلَّل إلى أي عنوان. موقع أُغلق لا يمكن فحصه، واختفاء نطاق احتيالي بحد ذاته علامة على أن الاحتيال كان حقيقياً.',
  French:
    "Ce domaine ne résout vers aucune adresse. Un site retiré ne peut pas être vérifié, et un domaine d'arnaque qui disparaît est en soi un signe que l'arnaque était réelle.",
  Spanish:
    'Ese dominio no resuelve a ninguna dirección. Un sitio retirado no se puede verificar, y que un dominio de estafa desaparezca es en sí mismo una señal de que la estafa era real.',
  German:
    'Diese Domain löst auf keine Adresse auf. Eine gelöschte Seite lässt sich nicht prüfen, und eine verschwundene Betrugsdomain ist selbst ein Zeichen dafür, dass der Betrug echt war.',
  Dutch:
    'Dat domein verwijst naar geen enkel adres. Een verwijderde site kan niet worden gecontroleerd, en een verdwenen scam-domein is op zichzelf een teken dat de scam echt was.',
};

function deadDomainLine(language: string) {
  return DEAD_DOMAIN[language] ?? DEAD_DOMAIN.English;
}

function verdictLine(language: string) {
  return VERDICT_LINE[language] ?? VERDICT_LINE.English;
}

function inputCopy(language: string) {
  return INPUT_COPY[language] ?? INPUT_COPY.English;
}

// What a person sends to the parent they are protecting. Written to the parent,
// not to the user, and never sent by the app: the WhatsApp box opens with the
// words in it, and the person edits or sends them. The app has no way to send
// a message on its own.
const PARENT_SHARE: Record<string, { dangerous: string; suspicious: string; button: string; hint: string }> = {
  Arabic: {
    dangerous: 'بابا، هذا الرابط احتيالي. لا تدفع أي مال ولا تعطِ أي كود لأي شخص. اتصل بي إذا وصلك شيء آخر. من سوسبري',
    suspicious: 'بابا، هذا الرابط مشبوه. لا تدفع أي مال ولا تعطِ أي كود لأي شخص. اتصل بي إذا وصلك شيء آخر. من سوسبري',
    button: 'أرسل التحذير إلى والدك',
    hint: 'يفتح واتساب والنص جاهز فيه، ويمكنك تعديله قبل الإرسال.',
  },
  English: {
    dangerous: 'Dad, this link is a scam. Do not pay anything and do not give anyone a code. Call me if anything else arrives. From Sussbury',
    suspicious: 'Dad, this link looks suspicious. Do not pay anything and do not give anyone a code. Call me if anything else arrives. From Sussbury',
    button: 'Send it to Dad',
    hint: 'WhatsApp opens with the text in it. You can change it before sending.',
  },
  French: {
    dangerous: "Papa, ce lien est une arnaque. Ne paie rien et ne donne aucun code à personne. Appelle-moi si autre chose arrive. De la part de Sussbury",
    suspicious: "Papa, ce lien est suspect. Ne paie rien et ne donne aucun code à personne. Appelle-moi si autre chose arrive. De la part de Sussbury",
    button: 'Envoyer à Papa',
    hint: 'WhatsApp s\'ouvre avec le texte. Vous pouvez le modifier avant d\'envoyer.',
  },
};

function parentShare(language: string) {
  return PARENT_SHARE[language] ?? PARENT_SHARE.English;
}

// The chain, in one sentence: where the link starts and where it lands. Only
// shown when the two are not the same host, because a site redirecting to
// itself is not news.
const REDIRECT_LINE: Record<string, { line: string; unread: string }> = {
  Arabic: {
    line: 'يمر الرابط عبر ⁨{from}⁩ ويصل إلى ⁨{to}⁩.',
    unread: 'يمر الرابط عبر ⁨{from}⁩ ويصل إلى ⁨{to}⁩، لكن الصفحة لم تُفتح.',
  },
  English: {
    line: 'The link goes through {from} and arrives at {to}.',
    unread: 'The link goes through {from} to {to}, and that page did not open.',
  },
  French: {
    line: 'Le lien passe par {from} et arrive sur {to}.',
    unread: "Le lien passe par {from} vers {to}, et cette page ne s'est pas ouverte.",
  },
};

function redirectCopy(language: string) {
  return REDIRECT_LINE[language] ?? REDIRECT_LINE.English;
}

function hostOfUrl(value: string): string {
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}


// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Verdict = 'safe' | 'suspicious' | 'dangerous' | 'unknown';

interface ScanRow {
  id: string;
  content_preview: string | null;
  verdict: Verdict;
  risk_level: string | null;
  threat_type: string | null;
  processing_status: string | null;
  risk_score: number | null;
  explanation: string | null;
  created_at: string;
  timestamp: Date;
  risk: 'Low' | 'Medium' | 'High';
}

interface CheckResult {
  verdict: Verdict;
  riskScore: number | null;
  reasons: string[];
  /** Context that is not a reason for the verdict, e.g. a registry that did not answer. */
  notes: string[];
  checkedAt: Date;
  url: string;
  /** The findings behind the verdict, kept so the taxonomy can name the scam. */
  signals?: ScanSignal[];
  /** What was checked, so the advice can fit it. */
  kind?: 'url' | 'wallet' | 'message';
  /**
   * The number in a message, when it carried one: the registry's answer, and
   * never a reason for the verdict.
   */
  phone?: { code: string; params: Record<string, string> } | null;
  /** Every address the link was sent to, when the scan followed it. */
  redirects?: string[];
}

type TabId = 'scanner' | 'history' | 'family' | 'settings' | 'owner';

// The wordmark is artwork, not type: the Arabic drawn above the Latin
// beneath it. No mark sits beside it any more, so the lockup is 2.58:1 rather
// than the 2.95:1 the shield made it. The height is fixed at 50px, the height of
// the old box, and the width follows from the ratio; nothing else in the bar
// moves because the logo is alone on its side of the row.
// The header is the one navy band on the page, in both themes, so the wordmark
// is always the ivory one and there is no variant to choose.
const AppLogo = () => (
  <img
    src="/brand/wordmark-dark.svg"
    alt="Sussbury"
    width={129}
    height={30}
    className="h-auto w-[129px] select-none"
  />
);

// A verdict is a chip: the verdict colour as its fill, navy text inside it, the
// word itself, and the sentence that says what it means. Colour never carries a
// verdict on its own, and it is never used as text on the light ground.
function verdictMeta(
  verdict: Verdict,
  copy: Record<string, string>,
  line: { safe: string; dangerous: string; unknown: string },
  kind: 'url' | 'wallet' | 'message' = 'url',
) {
  switch (verdict) {
    case 'safe' :       return {
        label: copy.safe,
        next: copy.nextSafe,
        line: line.safe,
        chip: 'bg-[var(--sussbury-safe)] text-[var(--sussbury-on-verdict)]',
        tone: 'border-[var(--sussbury-safe)]',
      };
    case 'suspicious' :       return {
        label: copy.suspicious,
        next: copy.nextSuspicious,
        // Not one of the three verdicts in the palette, so it takes the neutral
        // and says its meaning in words only.
        line: '',
        chip: 'bg-[var(--sussbury-neutral)] text-[var(--sussbury-on-neutral)]',
        tone: 'border-[var(--sussbury-neutral)]',
      };
    case 'dangerous' :       return {
        label: copy.dangerous,
        next: kind === 'message' ? copy.nextDangerousMessage : copy.nextDangerous,
        line: line.dangerous,
        chip: 'bg-[var(--sussbury-danger)] text-[var(--sussbury-on-verdict)]',
        tone: 'border-[var(--sussbury-danger)]',
      };
    default:
      return {
        label: copy.unknown,
        next: copy.nextUnknown,
        line: line.unknown,
        chip: 'bg-[var(--sussbury-unknown)] text-[var(--sussbury-on-verdict)]',
        tone: 'border-[var(--sussbury-unknown)]',
      };
  }
}

function rowRisk(riskLevel: string | null): 'Low' | 'Medium' | 'High' {
  if (riskLevel === 'high' || riskLevel === 'critical') return 'High';
  if (riskLevel === 'medium') return 'Medium';
  return 'Low';
}

// ---------------------------------------------------------------------------
// Scanner
// ---------------------------------------------------------------------------

interface ScannerProps {
  copy: Record<string, string>;
  language: UiLanguage;
  theme: 'light' | 'dark';
  history: ScanRow[];
  onChecked: () => Promise<void> | void;
  profile: any;
}

function Scanner({ copy, language, theme, history, onChecked, profile }: ScannerProps) {
  const [message, setMessage] = useState('');
  const [url, setUrl] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);

  const dark = theme === 'dark';
  const fields = inputCopy(language);
  const fieldClass = dark
    ? 'bg-[var(--sussbury-ground)] border-[var(--sussbury-border)] text-[var(--sussbury-text)] placeholder:text-[var(--sussbury-text-muted)]'
    : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)] text-[var(--sussbury-text)] placeholder:text-[var(--sussbury-text-muted)]';

  // The offline copy lives on the device: refreshed once a day while online,
  // and shown on screen so an offline verdict is never mistaken for a live one.
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [offlineCopy, setOfflineCopy] = useState<OfflineCopy | null>(storedCopy());
  const mc = moneyCopy(language);
  const [money, setMoney] = useState<{ target: MoneyTarget; display: string; count: number; firstAt: string | null; lastAt: string | null; reasons: Record<string, number> } | null>(null);
  const [moneyError, setMoneyError] = useState<string | null>(null);

  // The public page sends people here with a value to report. It is the whole
  // funnel: they arrive from a search result, sign in if they have to, and the
  // report card is already open on the value they were reading about.
  useEffect(() => {
    if (!profile) return;
    const requested = new URLSearchParams(window.location.search).get('report');
    if (!requested) return;
    let cancelled = false;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const response = await fetch('/api/v1/money/check', {
          method: 'POST',
          headers,
          body: JSON.stringify({ value: requested }),
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled || !response.ok || !data?.reports) return;
        setMoney({
          target: { kind: data.kind, value: data.value },
          display: data.display,
          count: Number(data.reports.count ?? 0),
          firstAt: data.reports.firstAt ?? null,
          lastAt: data.reports.lastAt ?? null,
          reasons: data.reports.reasons ?? {},
        });
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // The page still works without the card.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile]);
  const [pickingReason, setPickingReason] = useState(false);
  const [reported, setReported] = useState(false);

  // The answer lands under a tall form. On a phone that meant a finished check
  // looked like nothing happened: the verdict sat below the fold and the only
  // change on screen was the spinner stopping.
  const outcomeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!result && !money && !error) return;
    const node = outcomeRef.current;
    if (!node) return;
    const frame = requestAnimationFrame(() => {
      node.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [result, money, error]);

  useEffect(() => {
    refreshOfflineCopy().then((meta) => setOfflineCopy(meta)).catch(() => undefined);
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const handleCheck = async (event: FormEvent) => {
    event.preventDefault();
    if (isChecking) return;

    setError(null);
    setResult(null);

    const submitted = message.trim() || url.trim();
    const fromMessageField = message.trim().length > 0;
    setMoney(null);
    setMoneyError(null);
    setReported(false);
    setPickingReason(false);

        // A pasted message is not a URL either. It is recognised by shape: several
      // words, no scheme, and long enough to be a sentence rather than a name.
      const looksLikeMessage =
        fromMessageField ||
        (!/^[a-z][a-z0-9+.-]*:\/\//i.test(submitted) &&
        submitted.trim().split(/\s+/).length >= 4 &&
        !firstWalletAddress(submitted));
      if (looksLikeMessage) {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) { setError(copy.needAuth); return; }
        const response = await fetch('/api/v1/scans/analyze', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contentType: 'message',
            content: submitted,
            language: { English: 'en', Arabic: 'ar', French: 'fr', Spanish: 'es', German: 'de', Dutch: 'nl' }[language] || 'en',
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          // The server's sentence is written for an operator and arrives in
          // one language only; the screen gets the one written for the person.
          console.error('[Sussbury Scan]:', payload?.message || 'no message');
          setError(copy.serviceDown);
          setResult({ verdict: 'unknown', riskScore: null, reasons: [], notes: [], checkedAt: new Date(), url: submitted });
          return;
        }
        const ev = payload?.evidence ?? {};
        const messageSignals: ScanSignal[] = Array.isArray(ev.signals) ? ev.signals : [];
        const messageVerdict = payload?.scan?.verdict;
        setResult({
          verdict: messageVerdict === 'dangerous' ? 'dangerous' : messageVerdict === 'suspicious' ? 'suspicious' : 'safe',
          riskScore: typeof payload?.scan?.riskScore === 'number' ? payload.scan.riskScore : null,
          reasons: renderReasons(messageSignals.filter((s) => s.severity !== 'info' || s.code === 'MSG_LINK'), language),
          notes: [],
          checkedAt: new Date(),
          url: submitted.length > 80 ? `${submitted.slice(0, 77)}…` : submitted,
          signals: messageSignals,
          kind: 'message',
          phone: payload?.evidence?.phone ?? null,
        });
        return;
      }

      // A bare wallet address is not a URL: it has no host to fetch. It gets its
      // own path, which says what is knowable and what is not.
      // A bare address, or an address with the language that makes it a scam
      // around it, both go to the wallet path: the address is the subject either
      // way, and the demand is what turns it into a finding.
      const walletHit = firstWalletAddress(submitted);
      const bareWallet = walletHit && (!/[\s/]/.test(submitted) || detectWalletDemand(submitted)) ? walletHit : null;
      if (bareWallet) {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) { setError(copy.needAuth); return; }
        const response = await fetch('/api/v1/scans/analyze', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            contentType: 'wallet',
            content: submitted,
            language: { English: 'en', Arabic: 'ar', French: 'fr', Spanish: 'es', German: 'de', Dutch: 'nl' }[language] || 'en',
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          // The server's sentence is written for an operator and arrives in
          // one language only; the screen gets the one written for the person.
          console.error('[Sussbury Scan]:', payload?.message || 'no message');
          setError(copy.serviceDown);
          setResult({ verdict: 'unknown', riskScore: null, reasons: [], notes: [], checkedAt: new Date(), url: submitted });
          return;
        }
        const ev = payload?.evidence ?? {};
        const walletSignals: ScanSignal[] = Array.isArray(ev.signals) ? ev.signals : [];
        setResult({
          verdict: payload?.scan?.verdict === 'suspicious' ? 'suspicious' : 'unknown',
          riskScore: typeof payload?.scan?.riskScore === 'number' ? payload.scan.riskScore : null,
          reasons: renderReasons(walletSignals, language),
          notes: [],
          checkedAt: new Date(),
          url: submitted,
          signals: walletSignals,
          kind: 'wallet',
        });
        return;
      }

    // A phone number or an account is not a link, so it is read before the URL
    // parser ever sees it: the person does not have to say which one they mean.
    const moneyTarget = readMoneyTarget(submitted);
    if (moneyTarget) {
      // A link is also a money target, because a link can be reported. But a
      // link is first of all a thing to scan, and the report table answering
      // "not now" must not be the end of the check: that is how pressing تحقق
      // on a plain address came back with nothing but a report error.
      setIsChecking(true);
      let handled = false;
      try {
        const headers = await getAuthHeaders();
        if (!headers.Authorization) {
          if (moneyTarget.kind !== 'link') {
            setError(copy.needAuth);
            handled = true;
          }
        } else {
          const response = await fetch('/api/v1/money/check', {
            method: 'POST',
            headers,
            body: JSON.stringify({ value: submitted }),
          });
          if (response.ok) {
            const data = await response.json();
            setMoney({
              target: moneyTarget,
              display: data?.display ?? formatMoneyTarget(moneyTarget),
              count: Number(data?.reports?.count ?? 0),
              firstAt: data?.reports?.firstAt ?? null,
              lastAt: data?.reports?.lastAt ?? null,
              reasons: data?.reports?.reasons ?? {},
            });
            // A link still gets its scan: the report count is what people
            // said about it, the verdict is what the check found.
            handled = moneyTarget.kind !== 'link';
          } else if (moneyTarget.kind !== 'link') {
            setMoneyError(mc.failed);
            handled = true;
          }
        }
      } catch {
        if (moneyTarget.kind !== 'link') {
          setMoneyError(mc.failed);
          handled = true;
        }
      } finally {
        setIsChecking(false);
      }
      if (handled) return;
      // Not handled: it is a link, and it falls through to the scan below.
    }
    if (looksLikeMoneyTarget(submitted)) {
      setMoneyError(mc.invalid);
      return;
    }

    // People type www.google.com. A box that answers "enter a full link" to the
    // most obvious input in the world stops a stranger at the first interaction,
    // before anything has been checked. A scheme-less host is a link; it gets
    // https:// and is checked like any other.
    let parsed: URL;
    try {
      parsed = new URL(submitted);
    } catch {
      parsed = new URL(`https://${submitted}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      parsed = new URL(`https://${submitted}`);
    }
    // A host needs a dot and nothing that cannot appear in one. "hello" is a word,
    // not a site, and it gets a refusal that says what to do.
    if (!/^[a-z0-9.-]+$/i.test(parsed.hostname) || !parsed.hostname.includes('.') || parsed.hostname.startsWith('.') || parsed.hostname.endsWith('.')) {
      setError(copy.invalidUrl);
      return;
    }

    setIsChecking(true);
    try {
      // With no connection there is no scan to run, but the device still holds
      // a copy of the known-bad list. A hit is dangerous from that copy; a miss
      // only means it is not in the copy, which is never the same as safe.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const host = parsed.hostname.toLowerCase();
        const local = await checkOffline(host);
        const when = copyDateLabel(local.state === 'no-copy' ? null : local.copy, language);
        if (local.state === 'hit') {
          setResult({
            verdict: 'dangerous',
            riskScore: null,
            reasons: [copy.offlineHit.replace('{date}', when)],
            notes: [copy.offlineNote],
            checkedAt: new Date(),
            url: submitted,
            signals: [{ code: 'LISTED_BLOCKLIST', severity: 'high' }],
          });
        } else if (local.state === 'miss') {
          setResult({
            verdict: 'unknown',
            riskScore: null,
            reasons: [copy.offlineMiss.replace('{date}', when)],
            notes: [copy.offlineNote],
            checkedAt: new Date(),
            url: submitted,
          });
        } else {
          setResult({
            verdict: 'unknown',
            riskScore: null,
            reasons: [copy.offlineNoCopy],
            notes: [],
            checkedAt: new Date(),
            url: submitted,
          });
        }
        return;
      }

      const headers = await getAuthHeaders();
      if (!headers.Authorization) {
        setError(copy.needAuth);
        return;
      }

      const languageCodeMap: Record<string, string> = {
        English: 'en',
        Arabic: 'ar',
        French: 'fr',
        Spanish: 'es',
        German: 'de',
        Dutch: 'nl',
      };

      const response = await fetch('/api/v1/scans/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          contentType: 'url',
          content: submitted,
          language: languageCodeMap[language] || 'en',
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        if (payload?.code === 'DNS_NO_RECORD') {
          setResult({
            verdict: 'unknown',
            riskScore: null,
            reasons: [deadDomainLine(language)],
            notes: [],
            checkedAt: new Date(),
            url: submitted,
          });
          return;
        }
        setError(payload?.message || copy.serviceDown);
        setResult({ verdict: 'unknown', riskScore: null, reasons: [], notes: [], checkedAt: new Date(), url: submitted });
        return;
      }

      const data = await response.json();
      const scan = data?.scan ?? {};
      const evidence = data?.evidence ?? {};

      const verdict: Verdict =
        scan.verdict === 'safe' || scan.verdict === 'suspicious' || scan.verdict === 'dangerous'
          ? scan.verdict
          : 'unknown';

      // The WHY section has to explain the verdict, so it only carries signals
      // that argue for it. Informational ones, such as a registry that did not
      // answer, are context and go in the footnote instead: a missing
      // registration date is never the reason a site is called safe.
      const signals: ScanSignal[] = Array.isArray(evidence.signals) ? (evidence.signals as ScanSignal[]) : [];
      const supporting = signals.filter((signal) => signal.severity !== 'info');
      const informational = signals.filter((signal) => signal.severity === 'info' && signal.code !== 'NO_SIGNALS');

      let reasons: string[];
      let notes: string[] = [];
      if (verdict === 'unknown') {
        // Nothing was verified, so the informational lines ARE the explanation.
        reasons = renderReasons(
          signals.length > 0 ? signals : [{ code: 'PAGE_UNREACHABLE', severity: 'info' }],
          language,
        );
      } else if (verdict === 'safe') {
        // A safe verdict says why it is safe. A signal that reads like an
        // accusation under the word "safe" is worse than no reason at all: the
        // person is told both that the site is fine and that it is doing
        // something wrong, and they believe whichever half they read first.
        reasons = [copy.whySafe];
        notes = renderReasons(informational, language, 2);
      } else if (supporting.length > 0) {
        reasons = renderReasons(supporting, language);
        notes = renderReasons(informational, language, 2);
      } else {
        reasons = renderReasons([{ code: 'NO_SIGNALS', severity: 'info' }], language);
        notes = renderReasons(informational, language, 2);
      }

      setResult({
        verdict,
        riskScore: typeof scan.riskScore === 'number' ? scan.riskScore : null,
        signals,
        reasons: reasons.slice(0, 3),
        notes,
        checkedAt: new Date(),
        url: submitted,
        redirects: Array.isArray(evidence.redirects) ? (evidence.redirects as string[]) : [],
      });

      // Where the anger is: a dangerous verdict, and an address people can
      // report. The card asks; it does not insist.
      const reportTarget = readMoneyTarget(submitted);
      if (reportTarget && (verdict === 'dangerous' || verdict === 'suspicious')) {
        try {
          const auth = await getAuthHeaders();
          const reportResponse = await fetch('/api/v1/money/check', {
            method: 'POST',
            headers: auth,
            body: JSON.stringify({ value: submitted }),
          });
          const reportData = await reportResponse.json().catch(() => ({}));
          if (reportResponse.ok && reportData?.reports) {
            setMoney({
              target: { kind: reportData.kind, value: reportData.value },
              display: reportData.display,
              count: Number(reportData.reports.count ?? 0),
              firstAt: reportData.reports.firstAt ?? null,
              lastAt: reportData.reports.lastAt ?? null,
              reasons: reportData.reports.reasons ?? {},
            });
          }
        } catch {
          // A report card that cannot be built is left out; the verdict stands.
        }
      }

      if (profile?.role === 'senior' && profile.guardian_id && (verdict === 'dangerous' || scan.riskLevel === 'high' || scan.riskLevel === 'critical')) {
        await (supabase.from('family_alerts') as any).insert({
          senior_id: profile.id,
          guardian_id: profile.guardian_id,
          alert_type: 'critical_threat',
          message: `${profile.full_name || 'Family member'} checked a dangerous link: ${submitted.slice(0, 120)}`,
          is_read: false,
        });
      }

      setUrl('');
      setMessage('');
    } catch (err) {
      console.error('Link check failed:', err);
      setError(copy.serviceDown);
      setResult({ verdict: 'unknown', riskScore: null, reasons: [], notes: [], checkedAt: new Date(), url: submitted });
    } finally {
      setIsChecking(false);
      await onChecked();
    }
  };

  const meta = result ? verdictMeta(result.verdict, copy, verdictLine(language), result.kind ?? 'url') : null;
  // The taxonomy line is an argument, not decoration: it appears only on a
  // dangerous verdict whose findings name a category. Everywhere else, nothing.
  const scam = result && result.verdict === 'dangerous' ? matchScam(result.signals ?? []) : null;
  // The number in the message, when there was one: one sentence, and never a
  // reason for the verdict. A channel an institution publishes does not prove
  // who sent the message, and a number we do not hold does not prove anything
  // against it.
  const phoneLine = result?.phone
    ? renderReasons([{ code: result.phone.code, severity: 'info', params: result.phone.params }], language, 1)[0]
    : null;

  // Where a link lands, when it went somewhere else first. The engine already
  // follows the chain; this is the one sentence that shows it.
  const redirectLine = (() => {
    const hops = result?.redirects ?? [];
    if (!result || hops.length === 0) return null;
    const from = hostOfUrl(result.url);
    const to = hostOfUrl(hops[hops.length - 1]);
    if (!from || !to || from === to) return null;
    const words = redirectCopy(language);
    return (result.verdict === 'unknown' ? words.unread : words.line)
      .replace('{from}', from)
      .replace('{to}', to);
  })();

  // The message to the parent, and the WhatsApp box that carries it. The app
  // never sends it: the person reads it, edits it if they want, and sends it.
  const share = parentShare(language);
  const waHref =
    result && (result.verdict === 'dangerous' || result.verdict === 'suspicious')
      ? `https://wa.me/?text=${encodeURIComponent(result.verdict === 'dangerous' ? share.dangerous : share.suspicious)}`
      : null;

  return (
    <div className="space-y-8" dir={language === 'Arabic' ? 'rtl' : 'ltr'}>
      <section
        className={`rounded-[28px] border p-6 md:p-8 space-y-6 ${
 dark ? 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)]' : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)]'
 }`}
      >
        <header className="space-y-2">
          <h1 className={`text-2xl md:text-3xl font-normal tracking-tight ${dark ? 'text-[var(--sussbury-text)]' : 'text-[var(--sussbury-text)]'}`}>
            {copy.title}
          </h1>
          <p className={`text-sm leading-relaxed ${dark ? 'text-[var(--sussbury-text)]/60' : 'text-[var(--sussbury-text-muted)]'}`}>{copy.subtitle}</p>
        </header>

        <form onSubmit={handleCheck} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="check-message" className="block text-[11px] font-normal text-[var(--sussbury-text-muted)]">
              {fields.messageLabel}
            </label>
            <textarea
              id="check-message"
              rows={3}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={fields.messagePlaceholder}
              className={`w-full resize-none rounded-2xl border p-4 text-sm font-normal leading-relaxed outline-none focus:border-[var(--sussbury-accent)] ${fieldClass}`}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="check-link" className="block text-[11px] font-normal text-[var(--sussbury-text-muted)]">
              {fields.linkLabel}
            </label>
            <input
              id="check-link"
              type="text"
              inputMode="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={copy.placeholder}
              className={`w-full rounded-2xl border px-4 py-4 text-sm font-normal outline-none focus:border-[var(--sussbury-accent)] ${fieldClass}`}
            />
          </div>

          <button
            type="submit"
            disabled={isChecking}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--sussbury-accent)] px-7 py-4 text-sm font-medium text-[var(--sussbury-ground)] transition disabled:opacity-70"
          >
            {isChecking && <Loader2 className="w-4 h-4 animate-spin" />}
            {isChecking
              ? copy.checking
              : message.trim() !== ''
                ? copy.button
                : url.trim() === ''
                  ? mc.checkNeutral
                  : readMoneyTarget(url.trim())
                    ? (readMoneyTarget(url.trim())?.kind === 'account'
                        ? mc.checkAccount
                        : readMoneyTarget(url.trim())?.kind === 'link'
                          ? copy.button
                          : mc.checkPhone)
                    : looksLikeMoneyTarget(url.trim())
                      ? mc.checkNeutral
                      : copy.button}
          </button>

          {message.trim() !== '' && url.trim() !== '' && (
            <p className="text-[11px] leading-relaxed text-[var(--sussbury-text-muted)]">{fields.both}</p>
          )}
        </form>

        {!online && (
          <p className="flex items-center gap-2 text-[11px] font-normal text-[var(--sussbury-unknown-ink)]">
            <WifiOff className="w-3.5 h-3.5" />
            {offlineCopy
              ? copy.offlineCopyLabel.replace('{date}', copyDateLabel(offlineCopy, language))
              : copy.offlineNoCopy}
          </p>
        )}

        {error && (
          <div ref={outcomeRef} data-outcome="1" className="space-y-2 rounded-2xl border border-[var(--sussbury-danger-ink)]/30 p-4">
            <p role="alert" className="text-sm font-normal text-[var(--sussbury-danger-ink)]">
              {error}
            </p>
            {/* What was typed stays in the fields, so the retry is one tap. */}
            <button
              type="button"
              onClick={(event) => handleCheck(event as unknown as FormEvent)}
              className="rounded-xl border border-[var(--sussbury-border)] px-4 py-3 text-sm font-medium"
            >
              {copy.retry}
            </button>
          </div>
        )}

        {moneyError && (
          <p role="alert" className="text-xs font-normal text-[var(--sussbury-danger-ink)]">
            {moneyError}
          </p>
        )}

        {/* A phone number or an account: a count of reports and their dates.
            Never a verdict on the person behind the number. */}
        {money && (
          <div ref={outcomeRef} data-outcome="1" className={`rounded-2xl border p-5 space-y-3 ${dark ? 'border-[var(--sussbury-border)] bg-[var(--sussbury-ground)]' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-ground)]'}`}>
            <div className="flex items-baseline justify-between gap-3">
              <p className={`text-xl font-medium ${money.count > 0 ? 'text-[var(--sussbury-unknown-ink)]' : dark ? 'text-[var(--sussbury-text)]' : 'text-[var(--sussbury-text)]'}`}>
                {money.count === 0 ? mc.noReports : money.count === 1 ? mc.oneReport : mc.reports.replace('{n}', String(money.count))}
              </p>
              <span className={`text-[11px] font-normal ${dark ? 'text-[var(--sussbury-text)]/40' : 'text-[var(--sussbury-text-muted)]'}`}>
                {money.target.kind === 'phone' ? mc.phoneLabel : money.target.kind === 'link' ? (language === 'Arabic' ? 'رابط' : 'Link') : mc.accountLabel}
              </span>
            </div>
            {/* A phone number or a link is left-to-right even in an Arabic card. */}
            <p style={{ unicodeBidi: 'plaintext' }} className={`text-sm ${dark ? 'text-[var(--sussbury-text)]/60' : 'text-[var(--sussbury-text-muted)]'}`}>{money.display}</p>

            {money.count > 0 ? (
              <>
                <p className={`text-xs ${dark ? 'text-[var(--sussbury-text)]/50' : 'text-[var(--sussbury-text-muted)]'}`}>
                  {mc.dates
                    .replace('{first}', money.firstAt ? formatDay(money.firstAt, language) : '—')
                    .replace('{last}', money.lastAt ? formatDay(money.lastAt, language) : '—')}
                </p>
                <p className={`text-xs ${dark ? 'text-[var(--sussbury-text)]/50' : 'text-[var(--sussbury-text-muted)]'}`}>
                  {mc.reasons.replace(
                    '{list}',
                    Object.entries(money.reasons)
                      .sort((a, b) => Number(b[1]) - Number(a[1]))
                      .slice(0, 2)
                      .map(([reason, n]) => `${mc.reasons_[reason] ?? reason} (${n})`)
                      .join(', '),
                  )}
                </p>
              </>
            ) : (
              <p className={`text-xs ${dark ? 'text-[var(--sussbury-text)]/50' : 'text-[var(--sussbury-text-muted)]'}`}>
                {money.target.kind === 'phone' ? mc.noReportsNotePhone : mc.noReportsNoteAccount}
              </p>
            )}

            {reported ? (
              <p className={`text-xs font-normal ${dark ? 'text-[var(--sussbury-safe-ink)]' : 'text-[var(--sussbury-safe-ink)]'}`}>{mc.thanks}</p>
            ) : pickingReason ? (
              <div className="space-y-2">
                <p className={`text-[11px] font-normal ${dark ? 'text-[var(--sussbury-text)]/40' : 'text-[var(--sussbury-text-muted)]'}`}>{mc.reasonPrompt}</p>
                <div className="flex flex-wrap gap-2">
                  {REPORT_REASONS.map((reason) => (
                    <button
                      key={reason}
                      onClick={async () => {
                        try {
                          const headers = await getAuthHeaders();
                          const response = await fetch('/api/v1/money/report', {
                            method: 'POST',
                            headers,
                            body: JSON.stringify({ value: money.target.value, reason }),
                          });
                          if (response.ok || response.status === 429) setReported(true);
                          else setMoneyError(mc.failed);
                        } catch {
                          setMoneyError(mc.failed);
                        }
                        setPickingReason(false);
                      }}
                      className={`rounded-xl px-3 py-2 text-xs font-normal ${dark ? 'bg-[var(--sussbury-ground)] text-[var(--sussbury-text)]/70 hover:bg-[var(--sussbury-border)]' : 'bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)] hover:bg-[var(--sussbury-ground)]'}`}
                    >
                      {mc.reasons_[reason] ?? reason}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <button
                onClick={() => setPickingReason(true)}
                className={`rounded-xl px-4 py-3 text-sm font-medium ${dark ? 'bg-[var(--sussbury-ground)] text-[var(--sussbury-text)]' : 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)]'}`}
              >
                {mc.reportButton}
              </button>
            )}

            <p className={`text-[11px] leading-relaxed ${dark ? 'text-[var(--sussbury-text)]/35' : 'text-[var(--sussbury-text-muted)]'}`}>
              {money.target.kind === 'link'
                ? (language === 'Arabic' ? 'البلاغات ليست حكماً. لا تفتح رابطاً وصلك من رقم لا تعرفه.' : 'Reports are not a verdict. Do not open a link from a number you do not know.')
                : money.target.kind === 'phone' ? mc.disputePhone : mc.disputeAccount}
            </p>
          </div>
        )}

        {result && meta && (
            <div
              ref={outcomeRef}
              data-outcome="1"
              className={`space-y-5 rounded-2xl border bg-[var(--sussbury-surface)] p-6 text-[var(--sussbury-text)] ${meta.tone}`}
            >
              {/* The verdict, in a word and in a sentence. Never the colour
                  alone: the chip carries the word, and the line under it says
                  what it means and what not to do. */}
              <div className="flex flex-wrap items-center gap-3">
                <span className={`inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-semibold ${meta.chip}`}>
                  {meta.label}
                </span>
                {result.riskScore !== null && (
                  <span className="ms-auto shrink-0 text-[11px] text-[var(--sussbury-text-muted)]">
                    {copy.score}{' '}
                    <span className="font-medium tabular-nums text-[var(--sussbury-text)]">{result.riskScore}</span>
                  </span>
                )}
              </div>

              {meta.line && (
                <p className="text-[15px] font-medium leading-relaxed text-[var(--sussbury-text)]">{meta.line}</p>
              )}

              {redirectLine && (
                <p className="text-sm font-normal leading-relaxed text-[var(--sussbury-text)]">{redirectLine}</p>
              )}

              {/* A URL is left-to-right even in an Arabic card: without this the
                  scheme's slashes land at the wrong end and the address reads
                  "/https://…". plaintext keeps the ordering right and leaves the
                  line where the card puts it. */}
              <p
                style={{ unicodeBidi: 'plaintext' }}
                className="text-[11px] break-all text-[var(--sussbury-text-muted)]"
              >
                {result.url}
              </p>

              {result.reasons.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-normal uppercase tracking-wide text-[var(--sussbury-text-muted)]">{copy.reasons}</p>
                  <ul className="list-disc space-y-1 ps-5 text-sm font-normal leading-relaxed">
                    {result.reasons.map((reason, index) => (
                      <li key={index}>{reason}</li>
                    ))}
                  </ul>
                </div>
              )}

              {phoneLine && (
                <p className="rounded-xl border border-[var(--sussbury-border)] px-3 py-2 text-sm font-normal leading-relaxed text-[var(--sussbury-text)]">
                  {phoneLine}
                </p>
              )}

              {scam && (
                <div className="space-y-1">
                  <p className="text-sm font-normal leading-relaxed text-[var(--sussbury-text)]">
                    {scamLine(scam, language)}
                  </p>
                  {/* The citation is Latin. On its own line, left to right, it
                      cannot break across the brackets inside an Arabic
                      sentence. */}
                  <p dir="ltr" className="text-[11px] leading-relaxed text-[var(--sussbury-text-muted)]">
                    {SCAM_SOURCE}
                  </p>
                </div>
              )}

              {result.notes.length > 0 && (
                <p className="text-[11px] leading-relaxed text-[var(--sussbury-text-muted)]">
                  <span className="font-normal">{copy.noteLabel}: </span>
                  {result.notes.join(' ')}
                </p>
              )}

              <div className="space-y-1">
                <p className="text-[10px] font-normal uppercase tracking-wide text-[var(--sussbury-text-muted)]">{copy.nextSteps}</p>
                <p className="text-sm font-normal leading-relaxed">{meta.next}</p>
              </div>

              {waHref && (
                <div className="space-y-1 border-t border-[var(--sussbury-border)] pt-4">
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-xl border border-[var(--sussbury-border)] px-4 py-2 text-sm font-normal text-[var(--sussbury-text)] hover:bg-[var(--sussbury-ground)]"
                  >
                    {share.button}
                  </a>
                  <p className="text-[11px] leading-relaxed text-[var(--sussbury-text-muted)]">{share.hint}</p>
                </div>
              )}
            </div>
          )}
      </section>

      <section className="space-y-3">
        <h2 className={`text-xs font-normal ${dark ? 'text-[var(--sussbury-text)]/40' : 'text-[var(--sussbury-text-muted)]'}`}>
          {copy.recent}
        </h2>
        {history.length === 0 ? (
          <p className={`text-sm ${dark ? 'text-[var(--sussbury-text)]/40' : 'text-[var(--sussbury-text-muted)]'}`}>{copy.recentEmpty}</p>
        ) : (
          <ul className="space-y-2">
            {history.slice(0, 5).map((row) => {
              const rowMeta = verdictMeta(row.verdict, copy, verdictLine(language));
              return (
                <li
                  key={row.id}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-xs ${
 dark ? 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]/70' : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]'
 }`}
                >
                  <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${rowMeta.chip}`}>
                    {rowMeta.label}
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 truncate">{row.content_preview || '—'}</span>
                  <span dir="auto" className="ms-auto shrink-0 text-[10px] text-[var(--sussbury-text-muted)]">
                    {formatWhen(row.timestamp, language)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

function HistoryView({
  copy,
  language,
  theme,
  history,
  onClear,
  onExport,
}: {
  copy: Record<string, string>;
  language: UiLanguage;
  theme: 'light' | 'dark';
  history: ScanRow[];
  onClear: () => void;
  onExport: () => void;
}) {
  // A check is one line of what happened: what was checked, the verdict in a
  // word, the first reason, and when. Nothing here is a metric, and nothing is
  // counted up: the log answers "what did I check, and what did it say".
  return (
    <div className="mx-auto max-w-xl space-y-6" dir={language === 'Arabic' ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-normal tracking-tight text-[var(--sussbury-text)]">{copy.tabHistory}</h1>
        <div className="ms-auto flex gap-2">
          <button
            onClick={onExport}
            disabled={history.length === 0}
            className="rounded-xl border border-[var(--sussbury-border)] px-3 py-2 text-[10px] font-normal text-[var(--sussbury-text-muted)] disabled:opacity-40"
          >
            <Download className="w-3 h-3 inline me-1" />
            {copy.exportCsv}
          </button>
          <button
            onClick={onClear}
            disabled={history.length === 0}
            className="rounded-xl border border-[var(--sussbury-danger)]/30 px-3 py-2 text-[10px] font-normal text-[var(--sussbury-danger-ink)] disabled:opacity-40"
          >
            <Trash2 className="w-3 h-3 inline me-1" />
            {copy.clearHistory}
          </button>
        </div>
      </div>

      {history.length === 0 ? (
        <p className="text-sm text-[var(--sussbury-text-muted)]">{copy.emptyHistory}</p>
      ) : (
        <ul className="space-y-2">
          {history.map((row) => {
            const rowMeta = verdictMeta(row.verdict, copy, verdictLine(language));
            const reason = renderStoredExplanation(row.explanation, language, 1);
            return (
              <li
                key={row.id}
                className="rounded-xl border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] px-4 py-3"
              >
                <div className="flex items-start gap-3">
                  <span className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${rowMeta.chip}`}>
                    {rowMeta.label}
                  </span>
                  <p className="min-w-0 flex-1 text-sm text-[var(--sussbury-text)]">
                    <span dir="auto" className="inline-block max-w-full truncate align-bottom">
                      {row.content_preview || '—'}
                    </span>
                  </p>
                </div>
                {reason && (
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--sussbury-text-muted)]">{reason}</p>
                )}
                <p className="mt-1.5 text-[10px] tabular-nums text-[var(--sussbury-text-muted)]">
                  <span dir="auto">{formatWhen(row.timestamp, language)}</span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

interface DashboardProps {
  user: any;
  profile: any;
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
}

function Dashboard({ user, profile, language, setLanguage, theme, setTheme }: DashboardProps) {
  const uiLanguage: UiLanguage = language === 'Auto' ? 'Arabic' : language;
  const copy = COPY[uiLanguage];
  const dark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<TabId>('scanner');
  const [history, setHistory] = useState<ScanRow[]>([]);
  const [showHelp, setShowHelp] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [accountDeleted, setAccountDeleted] = useState(false);

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/v1/account/delete', { method: 'POST', headers });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setDeleteError(payload?.message || copy.serviceDown);
        return;
      }
      await supabase.auth.signOut();
      setAccountDeleted(true);
    } catch {
      setDeleteError(copy.serviceDown);
    } finally {
      setDeletingAccount(false);
    }
  };


  const fetchHistory = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('scan_history')
        .select('id, content_preview, verdict, risk_level, threat_type, processing_status, risk_score, explanation, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) {
        console.error('Could not load scan history:', error.message);
        return;
      }

      setHistory(
        (data ?? []).map((row: any) => ({
          id: row.id,
          content_preview: row.content_preview,
          verdict:
            row.verdict === 'safe' || row.verdict === 'suspicious' || row.verdict === 'dangerous'
              ? (row.verdict as Verdict)
              : 'unknown',
          risk_level: row.risk_level,
          threat_type: row.threat_type,
          processing_status: row.processing_status,
          risk_score: row.risk_score,
          explanation: row.explanation,
          created_at: row.created_at,
          timestamp: new Date(row.created_at),
          risk: rowRisk(row.risk_level),
        }))
      );
    } catch (error) {
      console.error('Scan history request failed:', error);
    }
  }, [user.id]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const clearHistory = async () => {
    try {
      await (supabase.from('scan_history') as any).delete().eq('user_id', user.id);
    } catch (error) {
      console.error('Could not clear scan history:', error);
    }
    setHistory([]);
  };

  const exportCsv = () => {
    if (history.length === 0) return;
    const rows = [
      ['Created at', 'Link', 'Verdict', 'Risk level', 'Status', 'Explanation'],
      ...history.map((row) => [
        row.created_at,
        row.content_preview ?? '',
        row.verdict,
        row.risk_level ?? '',
        row.processing_status ?? '',
        (row.explanation ?? '').replace(/\s+/g, ' '),
      ]),
    ];
    const csv = rows.map((cells) => cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `link-checks-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  // The owner tab is drawn only when the server says this account may see it;
  // the endpoint refuses everyone else whatever the client does.
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const response = await fetch('/api/v1/owner/dashboard?days=7', { headers });
        if (!cancelled) setIsOwner(response.ok);
      } catch {
        if (!cancelled) setIsOwner(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const tabs: { id: TabId; label: string; icon: any }[] = [
    { id: 'scanner', label: copy.tabScanner, icon: ShieldCheck },
    { id: 'history', label: copy.tabHistory, icon: HistoryIcon },
    { id: 'family', label: copy.tabFamily, icon: Users },
    ...(isOwner ? [{ id: 'owner' as TabId, label: copy.tabOwner, icon: BarChart3 }] : []),
    // A gear, not the language glyph: with the label hidden at phone width the
    // language icon read as "language", which is a thing inside Settings, not
    // the tab itself.
    { id: 'settings', label: copy.tabSettings, icon: SettingsIcon },
  ];

  return (
    <div
      className={`min-h-screen ${ ''} ${dark ? 'dark bg-[var(--sussbury-ground)] text-[var(--sussbury-text)]' : 'light bg-[var(--sussbury-ground)] text-[var(--sussbury-text)]'}`}
      dir={language === 'Arabic' ? 'rtl' : 'ltr'}
    >
      <header className="sticky top-0 z-30 border-b border-[var(--sussbury-header)] bg-[var(--sussbury-header)] text-[var(--sussbury-on-header)]">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <AppLogo />

          <div className="ms-auto flex items-center gap-1">
            <NotificationSystem language={uiLanguage} theme={theme} />
            <button
              onClick={() => setTheme(dark ? 'light' : 'dark')}
              aria-label="Toggle theme"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--sussbury-on-header)]/60 hover:text-[var(--sussbury-on-header)]"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setShowHelp(true)}
              aria-label={copy.help}
              className="hidden rounded-lg p-2 text-[var(--sussbury-on-header)]/60 hover:text-[var(--sussbury-on-header)] sm:inline-flex"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* The tabs sit in the header from the small breakpoint up. On a phone
            they move to the bar at the bottom of the page, where every one of
            them keeps its word: an icon alone never told anyone which tab was
            open, and two rows of icons in the header told them less. */}
        <nav className="mx-auto hidden max-w-3xl gap-1 overflow-x-auto px-2 pb-2 sm:flex sm:justify-start">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2.5 text-[11px] font-normal transition sm:px-3 sm:py-2 ${
 isActive
 ? 'bg-[var(--sussbury-ivory)] text-[var(--sussbury-navy)]'
 : 'text-[var(--sussbury-on-header)]/60 hover:text-[var(--sussbury-on-header)]'
 }`}
              >
                <Icon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-28 pt-6 sm:py-8">
        {activeTab === 'scanner' && (
          <Scanner
            copy={copy}
            language={uiLanguage}
            theme={theme}
            history={history}
            onChecked={fetchHistory}
            profile={profile}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            copy={copy}
            language={uiLanguage}
            theme={theme}
            history={history}
            onClear={clearHistory}
            onExport={exportCsv}
          />
        )}

        {activeTab === 'family' && <FamilyShield language={uiLanguage} />}

        {activeTab === 'owner' && isOwner && (
          <OwnerDashboard language={uiLanguage} dark={dark} onGoToCheck={() => setActiveTab('scanner')} />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            language={language}
            setLanguage={setLanguage}
            theme={theme}
            setTheme={setTheme}
            user={user}
            profile={profile}
            onLogout={handleLogout}
            onOpenHelp={() => setShowHelp(true)}
          />
        )}

        {activeTab === 'settings' && accountDeleted && (
          <section className={`mt-6 rounded-2xl border p-5 space-y-2 ${dark ? 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)]' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)]'}`}>
            <h2 className="text-sm font-medium">{copy.deletedTitle}</h2>
            <p className={`text-sm leading-relaxed ${dark ? 'text-[var(--sussbury-text-muted)]' : 'text-[var(--sussbury-text-muted)]'}`}>
              {copy.deletedBody}
            </p>
          </section>
        )}

        {activeTab === 'settings' && !accountDeleted && (
          <section className={`mt-6 rounded-2xl border p-5 space-y-3 ${dark ? 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)]' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)]'}`}>
            <h2 className="text-sm font-medium">{copy.deleteTitle}</h2>
            <p className={`text-sm leading-relaxed ${dark ? 'text-[var(--sussbury-text-muted)]' : 'text-[var(--sussbury-text-muted)]'}`}>
              {copy.deleteSentence}
            </p>
            {!confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                className="rounded-lg border border-[var(--sussbury-danger)]/60 px-4 py-2 text-sm text-[var(--sussbury-danger-ink)]"
              >
                {copy.deleteTitle}
              </button>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleDeleteAccount}
                  disabled={deletingAccount}
                  className="rounded-lg bg-[var(--sussbury-danger)] px-4 py-2 text-sm text-white disabled:opacity-60"
                >
                  {copy.deleteButton}
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className={`rounded-lg border px-4 py-2 text-sm ${dark ? 'border-[var(--sussbury-border)]' : 'border-[var(--sussbury-border)]'}`}
                >
                  {copy.deleteCancel}
                </button>
              </div>
            )}
            {deleteError && <p className="text-sm text-[var(--sussbury-danger-ink)]">{deleteError}</p>}
          </section>
        )}
      </main>

      {/* The phone tab bar: one row, every tab named, and the open tab marked
          by its word and a rule above it rather than by an icon alone. It sits
          under the page so the header stays a single row. */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] pb-[env(safe-area-inset-bottom)] sm:hidden">
        <div className="mx-auto flex max-w-3xl items-stretch justify-between px-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-1 flex-col items-center gap-1 px-1 pb-3 pt-2.5 text-[12px] leading-4 ${
                  isActive ? 'font-semibold text-[var(--sussbury-navy)]' : 'text-[var(--sussbury-text-muted)]'
                }`}
              >
                <span
                  className={`absolute left-1/2 top-0 h-[3px] w-7 -translate-x-1/2 rounded-b-full ${isActive ? 'bg-[var(--sussbury-navy)]' : 'bg-transparent'}`}
                />
                <Icon className="h-5 w-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AnimatePresence>
        {showHelp && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setShowHelp(false)}
          >
            <motion.div
              initial={{ scale: 0.96 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.96 }}
              onClick={(event) => event.stopPropagation()}
              className={`w-full max-w-lg rounded-3xl border p-6 space-y-4 ${
 dark ? 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)]' : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)]'
 }`}
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[var(--sussbury-accent)]" />
                <h2 className="text-lg font-normal">{copy.help}</h2>
                <button onClick={() => setShowHelp(false)} className="ms-auto opacity-60 hover:opacity-100" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className={`text-sm leading-relaxed ${dark ? 'text-[var(--sussbury-text)]/70' : 'text-[var(--sussbury-text-muted)]'}`}>{copy.helpBody}</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------------------
// App shell
// ---------------------------------------------------------------------------

// A share that arrived before sign-in is finished off here: once the session
// exists, go back to /share so the check runs without a second share.
function PendingShareRedirect({ userId }: { userId?: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!userId) return;
    try {
      if (localStorage.getItem(PENDING_SHARE_KEY)) navigate('/share', { replace: true });
    } catch {
      /* storage blocked: the person can open the checker themselves */
    }
  }, [userId, navigate]);
  return null;
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [language, setLanguage] = useState<AppLanguage>(() => {
    // Darija is the language this product is for, so it is where the app starts.
    // Once someone picks another one, the choice follows them to the next visit.
    try {
      const saved = localStorage.getItem('sussbury_language_v2');
      if (saved) return saved as AppLanguage;
    } catch {
      /* storage blocked: fall through to Darija */
    }
    return 'Arabic';
  });

  useEffect(() => {
    try {
      localStorage.setItem('sussbury_language_v2', language);
    } catch {
      /* storage blocked: the choice lasts this session */
    }
  }, [language]);
  const [isAuthReady, setIsAuthReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setIsAuthReady(true);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setIsAuthReady(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user) {
      supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()
        .then(({ data }) => setProfile(data));
    } else {
      setProfile(null);
    }
  }, [user]);

  // The theme class goes on the document element too, so the page behind the
  // app (and anything rendered outside the root div) takes the same tokens.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
  }, [theme]);

  // Arabic and Darija read right to left, so the page turns with the language
  // and the Arabic face takes over from Inter.
  useEffect(() => {
    const root = document.documentElement;
    const rtl = language === 'Arabic';
    root.setAttribute('dir', rtl ? 'rtl' : 'ltr');
    root.setAttribute('lang', rtl ? 'ar' : 'en');
  }, [language]);

  const currentLanguage: UiLanguage = language === 'Auto' ? 'Arabic' : language;

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[var(--sussbury-ground)] flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-[var(--sussbury-accent)]" />
      </div>
    );
  }

  return (
    <BrowserRouter>
      <PendingShareRedirect userId={user?.id} />
      <Routes>
        <Route path="/share" element={<ShareTargetPage user={user} language={currentLanguage} />} />
        <Route path="/reset-password" element={<ResetPasswordPage dark={theme === 'dark'} language={currentLanguage} />} />
        <Route
          path="/"
          element={
            user ? (
              <Dashboard
                user={user}
                profile={profile}
                language={language}
                setLanguage={setLanguage}
                theme={theme}
                setTheme={setTheme}
              />
            ) : (
              <AuthPage
                language={currentLanguage}
                dark={theme === 'dark'}
                onLanguageChange={(next) => setLanguage(next)}
                onSuccess={() => {
                  supabase.auth.getSession().then(({ data: { session } }) => {
                    if (session) setUser(session.user);
                  });
                }}
              />
            )
          }
        />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
