// ---------------------------------------------------------------------------
// The owner dashboard.
//
// Everything on this screen is an aggregate the server already computed; the
// page draws it and nothing else. Charts are plain SVG: no chart library, no
// dependency, because the bundle lands on a phone.
//
// Interaction earns its place: the range changes the numbers and the chart
// together, a bar can be focused and read with the keyboard, and a brand in the
// list filters the view with a visible way back. Nothing moves for decoration,
// and with prefers-reduced-motion nothing moves at all.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { getAuthHeaders } from '../lib/api';

type Lang = 'en' | 'ar' | 'fr' | 'es' | 'de' | 'nl';

interface DayRow {
  day: string;
  dangerous: number;
  suspicious: number;
  safe: number;
  unknown: number;
}

interface DashboardData {
  days: number;
  daily: DayRow[];
  brands: { brand: string; n: number }[];
  targets: { kind: string; value: string; n: number; last: string | null }[];
  reportsDaily: { day: string; n: number }[];
  brand: string | null;
  feeds: { name: string; enabled: boolean; licence: string | null; finishedAt: string | null; ok: boolean; written: number; error: string | null }[];
  alerts?: { source: string; message: string; at: string }[];
}

const COPY: Record<Lang, Record<string, string>> = {
  en: {
    title: 'Owner dashboard',
    range: 'Range',
    days: 'days',
    checks: 'Checks per day',
    chartTitle: 'Daily checks',
    danger: 'Danger rate',
    brands: 'Most imitated brands',
    targets: 'Most reported numbers and accounts',
    feeds: 'Feed health',
    feedAlert: 'Feed problem',
    reports: 'Reports',
    empty: 'Not enough data yet.',
    emptyChart: 'No checks in this range',
    emptyBrands: 'Nothing imitated yet.',
    emptyTargets: 'No reports have been filed yet.',
    emptyReports: 'No reports in this range.',
    filtering: 'Filtered to',
    clear: 'Clear filter',
    lastRun: 'Last successful pull',
    never: 'never',
    failed: 'failed',
    rows: 'rows',
    up: 'up',
    down: 'down',
    flat: 'flat',
    dangerous: 'Dangerous',
    safe: 'Safe',
    unknown: 'Could not verify',
    day: 'Day',
    noEarlier: 'no earlier period to compare',
    sparse: '{empty} of the {total} days had no checks.',
    off: 'off',
    summary: '{checks} checks in the last {days} days · {rate} flagged dangerous · {brandsPhrase} · {feeds}',
    summaryEmpty: 'No checks yet. Paste a link on the Check tab to start.',
    feedsHealthy: 'all feeds healthy',
    feedsSomeDown: '{n} feeds need attention',
    dangerSub: 'Share of checks that came back dangerous',
    checksSub: 'Every link checked, by day',
    brandsSub: 'Which brand each dangerous link claimed to be',
    reportsSub: 'Reports people filed, by day',
    chartSub: 'Each bar is one day, split by what the check found',
    firstPeriod: 'first period',
    vs: 'vs the {days} days before',
    perDay: 'about {n} a day on days with activity',
    noActivity: 'no active days yet',
    average: 'average {n} a day',
    latest: 'latest',
    emptyRun: '{empty} of the {total} days had no checks.',
    reportsEmpty: 'Reports people file will appear here, with the number or account and the date.',
    reportsGo: 'Check a link',
    feedsLine: '{healthyPhrase} · {limitedPhrase}{retired}',
    showFeeds: 'Show the list',
    hideFeeds: 'Hide the list',
    total: 'Total',
    activity: '{n} of {total} days had checks',
    retiredWord: 'retired',
    feedsHealthyOne: 'all feeds healthy',
    checksOne: '{n} check in the last {days} days',
    brandsOne: '1 brand imitated',
    brandsMany: '{n} brands imitated',
    feedsHealthyMany: 'all feeds healthy',
    limitedOne: '1 with a licence limit',
    limitedMany: '{n} with licence limits',
  },
  ar: {
    title: 'لوحة المالك',
    range: 'المدة',
    days: 'يوماً',
    checks: 'الفحوص يومياً',
    danger: 'نسبة الخطر',
    brands: 'أكثر العلامات انتحالاً',
    targets: 'أكثر الأرقام والحسابات المُبلَّغ عنها',
    feeds: 'حالة المصادر',
    feedAlert: 'مشكلة في المصدر',
    reports: 'التبليغات',
    empty: 'لا توجد بيانات كافية بعد.',
    emptyChart: 'لا فحوص في هذه المدة',
    emptyBrands: 'لا انتحال بعد.',
    emptyTargets: 'لم يُقدَّم أي تبليغ بعد.',
    emptyReports: 'لا توجد تبليغات في هذه المدة.',
    filtering: 'مُصفّى حسب',
    clear: 'إلغاء التصفية',
    lastRun: 'آخر سحب ناجح',
    never: 'أبداً',
    failed: 'فشل',
    rows: 'صفوف',
    up: 'ارتفاع',
    down: 'انخفاض',
    flat: 'ثابت',
    dangerous: 'خطير',
    safe: 'سليم',
    unknown: 'تعذّر التحقق',
    day: 'اليوم',
    noEarlier: 'لا توجد فترة سابقة للمقارنة',
    sparse: '{empty} من {total} يوماً بلا فحوص.',
    off: 'متوقف',
    summary: '{checks} فحصاً في آخر {days} يوماً · {rate} منها خطير · {brandsPhrase} · {feeds}',
    summaryEmpty: 'لا توجد فحوص بعد. الصق رابطاً في تبويب الفحص للبدء.',
    feedsHealthy: 'كل المصادر تعمل',
    feedsSomeDown: '{n} مصادر تحتاج انتباهاً',
    dangerSub: 'نسبة الفحوص التي جاءت خطيرة',
    checksSub: 'كل رابط تم فحصه، يوماً بيوم',
    brandsSub: 'العلامة التي انتحلها كل رابط خطير',
    reportsSub: 'التبليغات التي قدّمها الناس، يوماً بيوم',
    chartSub: 'كل عمود يوم واحد، مقسّماً حسب نتيجة الفحص',
    firstPeriod: 'الفترة الأولى',
    vs: 'مقارنة بـ {days} يوماً قبلها',
    perDay: 'نحو {n} يومياً في أيام النشاط',
    noActivity: 'لا أيام نشاط بعد',
    average: 'المتوسط {n} يومياً',
    latest: 'الأحدث',
    emptyRun: '{empty} من {total} يوماً بلا فحوص.',
    reportsEmpty: 'ستظهر هنا التبليغات التي يقدّمها الناس، مع الرقم أو الحساب والتاريخ.',
    reportsGo: 'افحص رابطاً',
    feedsLine: '{healthyPhrase} · {limitedPhrase}{retired}',
    showFeeds: 'إظهار القائمة',
    hideFeeds: 'إخفاء القائمة',
    total: 'الإجمالي',
    activity: '{n} من {total} يوماً فيها فحوص',
    retiredWord: 'متوقف',
    feedsHealthyOne: 'كل المصادر تعمل',
    checksOne: '{n} فحص في آخر {days} يوماً',
    brandsOne: 'علامة واحدة مُنتحَلة',
    brandsMany: '{n} علامات مُنتحَلة',
    feedsHealthyMany: 'كل المصادر تعمل',
    limitedOne: 'مصدر واحد بقيود ترخيص',
    limitedMany: '{n} مصادر بقيود ترخيص',
  },
  fr: {
    title: 'Tableau de bord du propriétaire',
    range: 'Période',
    days: 'jours',
    checks: 'Vérifications par jour',
    chartTitle: 'Vérifications par jour',
    danger: 'Taux de danger',
    brands: 'Marques les plus imitées',
    targets: 'Numéros et comptes les plus signalés',
    feeds: 'État des sources',
    feedAlert: 'Problème de source',
    reports: 'Signalements',
    empty: "Pas encore assez de données.",
    emptyChart: 'Aucune vérification sur cette période',
    emptyBrands: 'Aucune imitation.',
    emptyTargets: "Aucun signalement pour l'instant.",
    emptyReports: 'Aucun signalement sur cette période.',
    filtering: 'Filtré sur',
    clear: 'Retirer le filtre',
    lastRun: 'Dernier import réussi',
    never: 'jamais',
    failed: 'échec',
    rows: 'lignes',
    up: 'en hausse',
    down: 'en baisse',
    flat: 'stable',
    dangerous: 'Dangereux',
    safe: 'Sûr',
    unknown: 'Vérification impossible',
    day: 'Jour',
    noEarlier: "aucune période précédente à comparer",
    sparse: "{empty} jours sur {total} sans vérification.",
    off: 'désactivé',
    summary: '{checks} vérifications sur les {days} derniers jours · {rate} signalées dangereuses · {brandsPhrase} · {feeds}',
    summaryEmpty: "Aucune vérification pour l'instant. Collez un lien dans l'onglet Vérifier pour commencer.",
    feedsHealthy: 'toutes les sources fonctionnent',
    feedsSomeDown: '{n} sources à surveiller',
    dangerSub: 'Part des vérifications revenues dangereuses',
    checksSub: 'Toutes les vérifications, jour par jour',
    brandsSub: 'La marque que chaque lien dangereux prétendait être',
    reportsSub: 'Signalements déposés, jour par jour',
    chartSub: 'Chaque barre est un jour, répartie selon le résultat',
    firstPeriod: 'première période',
    vs: 'contre les {days} jours précédents',
    perDay: 'environ {n} par jour les jours actifs',
    noActivity: "aucun jour d'activité",
    average: 'moyenne de {n} par jour',
    latest: 'dernier',
    emptyRun: '{empty} des {total} jours sans vérification.',
    reportsEmpty: 'Les signalements déposés apparaîtront ici, avec le numéro ou le compte et la date.',
    reportsGo: 'Vérifier un lien',
    feedsLine: '{healthyPhrase} · {limitedPhrase}{retired}',
    showFeeds: 'Afficher la liste',
    hideFeeds: 'Masquer la liste',
    total: 'Total',
    activity: '{n} jours sur {total} avec des vérifications',
    retiredWord: 'retiré',
    feedsHealthyOne: 'toutes les sources fonctionnent',
    checksOne: '{n} vérification sur les {days} derniers jours',
    brandsOne: '1 marque imitée',
    brandsMany: '{n} marques imitées',
    feedsHealthyMany: 'toutes les sources fonctionnent',
    limitedOne: '1 avec limite de licence',
    limitedMany: '{n} avec limites de licence',
  },
  es: {
    title: 'Panel del propietario',
    range: 'Periodo',
    days: 'días',
    checks: 'Comprobaciones por día',
    chartTitle: 'Comprobaciones por día',
    danger: 'Tasa de peligro',
    brands: 'Marcas más imitadas',
    targets: 'Números y cuentas más denunciados',
    feeds: 'Estado de las fuentes',
    feedAlert: 'Problema de fuente',
    reports: 'Denuncias',
    empty: 'Todavía no hay datos suficientes.',
    emptyChart: 'Sin comprobaciones en este periodo',
    emptyBrands: 'Nada imitado aún.',
    emptyTargets: 'Todavía no se ha enviado ninguna denuncia.',
    emptyReports: 'No hay denuncias en este periodo.',
    filtering: 'Filtrado por',
    clear: 'Quitar filtro',
    lastRun: 'Última descarga correcta',
    never: 'nunca',
    failed: 'falló',
    rows: 'filas',
    up: 'sube',
    down: 'baja',
    flat: 'igual',
    dangerous: 'Peligroso',
    safe: 'Seguro',
    unknown: 'No se pudo verificar',
    day: 'Día',
    noEarlier: 'no hay periodo anterior con el que comparar',
    sparse: '{empty} de los {total} días sin comprobaciones.',
    off: 'desactivado',
    summary: '{checks} comprobaciones en los últimos {days} días · {rate} marcadas como peligrosas · {brandsPhrase} · {feeds}',
    summaryEmpty: 'Aún no hay comprobaciones. Pega un enlace en la pestaña Comprobar para empezar.',
    feedsHealthy: 'todas las fuentes funcionan',
    feedsSomeDown: '{n} fuentes necesitan atención',
    dangerSub: 'Proporción de comprobaciones que salieron peligrosas',
    checksSub: 'Todos los enlaces comprobados, día a día',
    brandsSub: 'Qué marca decía ser cada enlace peligroso',
    reportsSub: 'Denuncias enviadas, día a día',
    chartSub: 'Cada barra es un día, dividida por lo que encontró la comprobación',
    firstPeriod: 'primer periodo',
    vs: 'frente a los {days} días anteriores',
    perDay: 'unos {n} al día en días con actividad',
    noActivity: 'aún no hay días con actividad',
    average: 'media de {n} al día',
    latest: 'último',
    emptyRun: '{empty} de los {total} días sin comprobaciones.',
    reportsEmpty: 'Las denuncias que envíe la gente aparecerán aquí, con el número o la cuenta y la fecha.',
    reportsGo: 'Comprobar un enlace',
    feedsLine: '{healthyPhrase} · {limitedPhrase}{retired}',
    showFeeds: 'Ver la lista',
    hideFeeds: 'Ocultar la lista',
    total: 'Total',
    activity: '{n} de {total} días con comprobaciones',
    retiredWord: 'retirado',
    feedsHealthyOne: 'todas las fuentes funcionan',
    checksOne: '{n} comprobación en los últimos {days} días',
    brandsOne: '1 marca imitada',
    brandsMany: '{n} marcas imitadas',
    feedsHealthyMany: 'todas las fuentes funcionan',
    limitedOne: '1 con límite de licencia',
    limitedMany: '{n} con límites de licencia',
  },
  de: {
    title: 'Eigentümer-Übersicht',
    range: 'Zeitraum',
    days: 'Tage',
    checks: 'Prüfungen pro Tag',
    chartTitle: 'Prüfungen pro Tag',
    danger: 'Gefahrenquote',
    brands: 'Meist nachgeahmte Marken',
    targets: 'Meistgemeldete Nummern und Konten',
    feeds: 'Zustand der Quellen',
    feedAlert: 'Quellenproblem',
    reports: 'Meldungen',
    empty: 'Noch nicht genug Daten.',
    emptyChart: 'Keine Prüfungen in diesem Zeitraum',
    emptyBrands: 'Noch nichts imitiert.',
    emptyTargets: 'Es wurde noch nichts gemeldet.',
    emptyReports: 'Keine Meldungen in diesem Zeitraum.',
    filtering: 'Gefiltert nach',
    clear: 'Filter entfernen',
    lastRun: 'Letzter erfolgreicher Abruf',
    never: 'nie',
    failed: 'fehlgeschlagen',
    rows: 'Zeilen',
    up: 'steigend',
    down: 'fallend',
    flat: 'gleich',
    dangerous: 'Gefährlich',
    safe: 'Sicher',
    unknown: 'Nicht prüfbar',
    day: 'Tag',
    noEarlier: 'kein früherer Zeitraum zum Vergleich',
    sparse: '{empty} von {total} Tagen ohne Prüfungen.',
    off: 'aus',
    summary: '{checks} Prüfungen in den letzten {days} Tagen · {rate} als gefährlich eingestuft · {brandsPhrase} · {feeds}',
    summaryEmpty: 'Noch keine Prüfungen. Füge im Tab Prüfen einen Link ein.',
    feedsHealthy: 'alle Quellen laufen',
    feedsSomeDown: '{n} Quellen brauchen Aufmerksamkeit',
    dangerSub: 'Anteil der Prüfungen, die gefährlich ausgingen',
    checksSub: 'Jeder geprüfte Link, Tag für Tag',
    brandsSub: 'Welche Marke jeder gefährliche Link vorgab zu sein',
    reportsSub: 'Eingegangene Meldungen, Tag für Tag',
    chartSub: 'Jeder Balken ist ein Tag, geteilt nach dem Ergebnis',
    firstPeriod: 'erster Zeitraum',
    vs: 'gegen die {days} Tage davor',
    perDay: 'etwa {n} pro Tag an aktiven Tagen',
    noActivity: 'noch keine aktiven Tage',
    average: 'im Schnitt {n} pro Tag',
    latest: 'zuletzt',
    emptyRun: '{empty} von {total} Tagen ohne Prüfung.',
    reportsEmpty: 'Meldungen erscheinen hier, mit Nummer oder Konto und Datum.',
    reportsGo: 'Link prüfen',
    feedsLine: '{healthyPhrase} · {limitedPhrase}{retired}',
    showFeeds: 'Liste zeigen',
    hideFeeds: 'Liste ausblenden',
    total: 'Gesamt',
    activity: '{n} von {total} Tagen mit Prüfungen',
    retiredWord: 'ausgemustert',
    feedsHealthyOne: 'alle Quellen laufen',
    checksOne: '{n} Prüfung in den letzten {days} Tagen',
    brandsOne: '1 Marke imitiert',
    brandsMany: '{n} Marken imitiert',
    feedsHealthyMany: 'alle Quellen laufen',
    limitedOne: '1 mit Lizenzgrenze',
    limitedMany: '{n} mit Lizenzgrenzen',
  },
  nl: {
    title: 'Eigenaarsoverzicht',
    range: 'Periode',
    days: 'dagen',
    checks: 'Controles per dag',
    chartTitle: 'Controles per dag',
    danger: 'Gevarenratio',
    brands: 'Meest nagebootste merken',
    targets: 'Meest gemelde nummers en rekeningen',
    feeds: 'Status van de bronnen',
    feedAlert: 'Bronprobleem',
    reports: 'Meldingen',
    empty: 'Nog niet genoeg gegevens.',
    emptyChart: 'Geen controles in deze periode',
    emptyBrands: 'Nog niets nagebootst.',
    emptyTargets: 'Er is nog niets gemeld.',
    emptyReports: 'Geen meldingen in deze periode.',
    filtering: 'Gefilterd op',
    clear: 'Filter wissen',
    lastRun: 'Laatste geslaagde ophaalactie',
    never: 'nooit',
    failed: 'mislukt',
    rows: 'rijen',
    up: 'stijgend',
    down: 'dalend',
    flat: 'gelijk',
    dangerous: 'Gevaarlijk',
    safe: 'Veilig',
    unknown: 'Niet te controleren',
    day: 'Dag',
    noEarlier: 'geen eerdere periode om mee te vergelijken',
    sparse: '{empty} van de {total} dagen zonder controles.',
    off: 'uit',
    summary: '{checks} controles in de laatste {days} dagen · {rate} als gevaarlijk gemarkeerd · {brandsPhrase} · {feeds}',
    summaryEmpty: 'Nog geen controles. Plak een link op het tabblad Controleren om te beginnen.',
    feedsHealthy: 'alle bronnen werken',
    feedsSomeDown: '{n} bronnen vragen aandacht',
    dangerSub: 'Deel van de controles dat gevaarlijk uitviel',
    checksSub: 'Elke gecontroleerde link, per dag',
    brandsSub: 'Welk merk elke gevaarlijke link beweerde te zijn',
    reportsSub: 'Meldingen van mensen, per dag',
    chartSub: 'Elke balk is een dag, verdeeld naar wat de controle vond',
    firstPeriod: 'eerste periode',
    vs: 'tegen de {days} dagen ervoor',
    perDay: 'ongeveer {n} per dag op actieve dagen',
    noActivity: 'nog geen actieve dagen',
    average: 'gemiddeld {n} per dag',
    latest: 'laatst',
    emptyRun: '{empty} van de {total} dagen zonder controle.',
    reportsEmpty: 'Meldingen verschijnen hier, met het nummer of account en de datum.',
    reportsGo: 'Een link controleren',
    feedsLine: '{healthyPhrase} · {limitedPhrase}{retired}',
    showFeeds: 'Lijst tonen',
    hideFeeds: 'Lijst verbergen',
    total: 'Totaal',
    activity: '{n} van {total} dagen met controles',
    retiredWord: 'buiten gebruik',
    feedsHealthyOne: 'alle bronnen werken',
    checksOne: '{n} controle in de laatste {days} dagen',
    brandsOne: '1 merk nagebootst',
    brandsMany: '{n} merken nagebootst',
    feedsHealthyMany: 'alle bronnen werken',
    limitedOne: '1 met licentiegrens',
    limitedMany: '{n} met licentiegrenzen',
  },
};

function langOf(language: string): Lang {
  const value = (language || '').toLowerCase();
  if (value.startsWith('ar') || value === 'arabic') return 'ar';
  if (value.startsWith('fr') || value === 'french') return 'fr';
  if (value.startsWith('es') || value === 'spanish') return 'es';
  if (value.startsWith('de') || value === 'german') return 'de';
  if (value.startsWith('nl') || value === 'dutch') return 'nl';
  return 'en';
}

const VERDICT_COLOURS = {
  dangerous: 'var(--sussbury-danger)',
  safe: 'var(--sussbury-safe)',
  unknown: 'var(--sussbury-unknown)',
  suspicious: 'var(--sussbury-text-muted)',
};

// ---------------------------------------------------------------------------
// Numbers. One place decides how a figure is written, so the same count never
// appears two ways on one page: grouped digits, and a short form only once the
// number is big enough that the digits stop being readable.
// ---------------------------------------------------------------------------
const grouped = (value: number): string => Math.round(value).toLocaleString('en-US');

function compact(value: number): string {
  if (value < 10_000) return grouped(value);
  if (value < 1_000_000) return `${(value / 1000).toFixed(value < 100_000 ? 1 : 0)}K`;
  return `${(value / 1_000_000).toFixed(1)}M`;
}

// A percentage keeps a decimal only while it is small enough for the decimal to
// mean something.
function percent(part: number, whole: number): string {
  if (whole === 0) return '—';
  const value = (part / whole) * 100;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;
}

interface Props {
  language: string;
  dark: boolean;
  onGoToCheck?: () => void;
}

export function OwnerDashboard({ language, dark, onGoToCheck }: Props) {
  const copy = COPY[langOf(language)];
  const rtl = langOf(language) === 'ar';
  const [days, setDays] = useState(14);
  const [data, setData] = useState<DashboardData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'forbidden' | 'error'>('loading');
  const [brand, setBrand] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [feedsOpen, setFeedsOpen] = useState(false);
  const barsRef = useRef<Array<HTMLButtonElement | null>>([]);

  const load = useCallback(async (range: number, brandFilter: string | null) => {
    setState('loading');
    try {
      const headers = await getAuthHeaders();
      const query = `/api/v1/owner/dashboard?days=${range}${brandFilter ? `&brand=${encodeURIComponent(brandFilter)}` : ''}`;
      const response = await fetch(query, { headers });
      if (response.status === 403) {
        setState('forbidden');
        return;
      }
      if (!response.ok) {
        setState('error');
        return;
      }
      const payload = await response.json();
      setData(payload as DashboardData);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    void load(days, brand);
  }, [days, brand, load]);

  const totals = useMemo(() => {
    if (!data) return { dangerous: 0, safe: 0, unknown: 0, suspicious: 0, all: 0 };
    return data.daily.reduce(
      (sum, row) => ({
        dangerous: sum.dangerous + row.dangerous,
        safe: sum.safe + row.safe,
        unknown: sum.unknown + row.unknown,
        suspicious: sum.suspicious + row.suspicious,
        all: sum.all + row.dangerous + row.safe + row.unknown + row.suspicious,
      }),
      { dangerous: 0, safe: 0, unknown: 0, suspicious: 0, all: 0 },
    );
  }, [data]);

  // The direction of the danger rate compares the two halves of the range.
  const direction = useMemo(() => {
    if (!data || data.daily.length < 4) return { word: copy.noEarlier, delta: null as number | null };
    const half = Math.floor(data.daily.length / 2);
    const rate = (rows: DayRow[]) => {
      const total = rows.reduce((n, r) => n + r.dangerous + r.safe + r.unknown + r.suspicious, 0);
      const bad = rows.reduce((n, r) => n + r.dangerous, 0);
      return total === 0 ? 0 : bad / total;
    };
    const beforeRows = data.daily.slice(0, half);
    const beforeTotal = beforeRows.reduce((n, r) => n + r.dangerous + r.safe + r.unknown + r.suspicious, 0);
    // Nothing to compare against is not a zero per cent change.
    if (beforeTotal === 0) return { word: copy.noEarlier, delta: null as number | null };
    const before = rate(beforeRows);
    const after = rate(data.daily.slice(half));
    const delta = Math.round((after - before) * 100);
    return { word: delta > 0 ? copy.up : delta < 0 ? copy.down : copy.flat, delta: delta as number | null };
  }, [data, copy]);

  const maxDay = useMemo(
    () => Math.max(1, ...(data?.daily ?? []).map((row) => row.dangerous + row.safe + row.unknown + row.suspicious)),
    [data],
  );

  if (state === 'forbidden') return null;

  const surface = 'rounded-2xl border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] p-4 sm:p-5';
  // One focal surface, one step lighter than the cards around it, so the eye
  // has somewhere to land. A surface change, not a colour fill.
  const focal = 'rounded-2xl border border-[var(--sussbury-accent)]/35 bg-[var(--sussbury-accent)]/10 p-4 sm:p-5';
  const muted = 'text-[var(--sussbury-text-muted)]';
  const sub = 'text-[11px] leading-relaxed text-[var(--sussbury-text-muted)]';
  const cardHead = 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5';

  const rows = data?.daily ?? [];
  const activeDays = rows.filter((row) => row.dangerous + row.safe + row.unknown + row.suspicious > 0).length;
  const brandCount = data?.brands.length ?? 0;
  const reportsTotal = (data?.reportsDaily ?? []).reduce((n, row) => n + row.n, 0);
  const enabledFeeds = (data?.feeds ?? []).filter((feed) => feed.enabled);
  const healthyFeeds = enabledFeeds.filter((feed) => feed.ok).length;
  const limitedFeeds = (data?.feeds ?? []).filter((feed) => !feed.enabled);
  const retired = limitedFeeds.find((feed) => /retir/i.test(feed.licence ?? ''));
  const averagePerActiveDay = activeDays === 0 ? 0 : Math.round(totals.all / activeDays);

  const summary = totals.all === 0
    ? copy.summaryEmpty
    : (totals.all === 1 ? copy.checksOne : copy.summary)
        .replace('{checks}', grouped(totals.all))
        .replace('{days}', String(data?.days ?? days))
        .replace('{rate}', percent(totals.dangerous, totals.all))
        .replace('{brands}', '')
        .replace(
          '{brandsPhrase}',
          brandCount === 1 ? copy.brandsOne : copy.brandsMany.replace('{n}', String(brandCount)),
        )
        .replace('{feeds}', healthyFeeds === enabledFeeds.length && enabledFeeds.length > 0 ? copy.feedsHealthy : copy.feedsSomeDown.replace('{n}', String(enabledFeeds.length - healthyFeeds)));

  return (
    <div className="space-y-5" dir={rtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl text-[var(--sussbury-text)]">{copy.title}</h1>
          {state === 'ready' && data && (
            <p className={`mt-1 text-xs leading-relaxed ${muted}`}>{summary}</p>
          )}
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-[var(--sussbury-border)] p-1">
          {[7, 14, 30].map((value) => (
            <button
              key={value}
              onClick={() => setDays(value)}
              aria-pressed={days === value}
              className={`rounded-lg px-3 py-1.5 text-sm tabular-nums transition-colors ${
                days === value
                  ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)]'
                  : 'text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-text)]'
              }`}
            >
              {value} {copy.days}
            </button>
          ))}
        </div>
      </div>

      {brand && (
        <div className="flex items-center gap-2 text-sm">
          <span className={muted}>{copy.filtering}:</span>
          <span className="text-[var(--sussbury-text)]">{brand}</span>
          <button onClick={() => setBrand(null)} className="text-[var(--sussbury-accent)] underline">
            {copy.clear}
          </button>
        </div>
      )}

      {state === 'loading' && <p className={`text-sm ${muted}`}>{copy.empty}</p>}
      {state === 'error' && <p className="text-sm text-[var(--sussbury-danger)]">{copy.empty}</p>}

      {state === 'ready' && data && (
        <>
          <div className="grid gap-4 md:grid-cols-12">
            <section className={`${focal} md:col-span-5`} aria-label={copy.danger}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-xs text-[var(--sussbury-text)]">{copy.danger}</p>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] tabular-nums ${
                    direction.delta === null
                      ? 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)]'
                      : 'border-transparent bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)]'
                  }`}
                >
                  {direction.delta === null
                    ? copy.firstPeriod
                    : `${direction.word} ${Math.abs(direction.delta)}% · ${copy.vs.replace('{days}', String(Math.floor(rows.length / 2)))}`}
                </span>
              </div>
              <p className="mt-1 text-4xl tabular-nums text-[var(--sussbury-text)]">{percent(totals.dangerous, totals.all)}</p>
              <p className={`mt-0.5 ${sub}`}>{copy.dangerSub}</p>
              <p className={`mt-1.5 text-[11px] tabular-nums ${muted}`}>
                {activeDays === 0 ? copy.noActivity : copy.perDay.replace('{n}', grouped(averagePerActiveDay))}
              </p>
            </section>

            <section className={`${surface} md:col-span-7`} aria-label={copy.checks}>
              <p className="text-xs text-[var(--sussbury-text)]">{copy.checks}</p>
              <p className="mt-1 text-4xl tabular-nums text-[var(--sussbury-text)]">{grouped(totals.all)}</p>
              <p className={`mt-1 text-[11px] tabular-nums ${muted}`}>
                {copy.activity.replace('{n}', grouped(activeDays)).replace('{total}', grouped(rows.length))}
              </p>
            </section>

            <section className={`${surface} md:col-span-12`} aria-label={copy.chartTitle}>
              <div className={cardHead}>
                <p className="text-xs text-[var(--sussbury-text)]">{copy.chartTitle}</p>
                <p className={`text-[11px] ${muted}`}>{copy.chartSub}</p>
              </div>
              <DayChart
                rows={rows}
                copy={copy}
                muted={muted}
                maxDay={maxDay}
                average={averagePerActiveDay}
                active={active}
                setActive={setActive}
                barsRef={barsRef}
              />
            </section>

            <section className={`${surface} md:col-span-7`} aria-label={copy.brands}>
              <div className={cardHead}>
                <p className="text-xs text-[var(--sussbury-text)]">{copy.brands}</p>
                <p className={sub}>{copy.brandsSub}</p>
              </div>
              {data.brands.length === 0 ? (
                <p className={`mt-3 text-sm ${muted}`}>{copy.emptyBrands}</p>
              ) : (
                <ul className="mt-2 space-y-0.5">
                  {data.brands.map((row) => (
                    <li key={row.brand}>
                      <button
                        onClick={() => setBrand(row.brand)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg py-1 text-sm text-[var(--sussbury-text)] hover:text-[var(--sussbury-accent)]"
                      >
                        <span className="truncate">{row.brand}</span>
                        <span className={`tabular-nums ${muted}`}>{grouped(row.n)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={`${surface} flex flex-col md:col-span-5`} aria-label={copy.reports}>
              <p className="text-xs text-[var(--sussbury-text)]">{copy.reports}</p>
              {reportsTotal === 0 && data.targets.length === 0 ? (
                <div className="mt-auto pt-3">
                  {onGoToCheck && (
                    <button onClick={onGoToCheck} className="text-sm text-[var(--sussbury-accent)] underline">
                      {copy.reportsGo}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-1 flex-col">
                  <p className="mt-1 text-2xl tabular-nums text-[var(--sussbury-text)]">{grouped(reportsTotal)}</p>
                  {onGoToCheck && (
                    <button onClick={onGoToCheck} className="mt-auto pt-3 text-sm text-[var(--sussbury-accent)] underline">
                      {copy.reportsGo}
                    </button>
                  )}
                  {data.targets.length > 0 && (
                    <ul className="mt-2 space-y-0.5">
                      {data.targets.slice(0, 5).map((row) => (
                        <li key={`${row.kind}-${row.value}`} className="flex items-center justify-between gap-3 text-sm">
                          <span className="truncate text-[var(--sussbury-text)]">{row.value}</span>
                          <span className={`tabular-nums ${muted}`}>{grouped(row.n)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          </div>

          <section className="rounded-2xl border border-[var(--sussbury-border)] px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] tabular-nums text-[var(--sussbury-text-muted)]">
                {copy.feedsLine
                  .replace('{healthyPhrase}', healthyFeeds === 1 ? copy.feedsHealthyOne : copy.feedsHealthyMany)
                  .replace('{limitedPhrase}', limitedFeeds.length === 1 ? copy.limitedOne : copy.limitedMany.replace('{n}', String(limitedFeeds.length)))
                  .replace(
                    '{retired}',
                    retired
                      ? `${retired.name} ${copy.retiredWord}${(() => {
                          const date = (retired.licence ?? '').match(/(\d{1,2} \w{3,} \d{4})/);
                          return date ? ` · ${date[1]}` : '';
                        })()}`
                      : '',
                  )}
              </p>
              <button
                onClick={() => setFeedsOpen((open) => !open)}
                aria-expanded={feedsOpen}
                className="text-[11px] text-[var(--sussbury-accent)] underline"
              >
                {feedsOpen ? copy.hideFeeds : copy.showFeeds}
              </button>
            </div>
            {feedsOpen && (
              <ul className="mt-3 space-y-2">
                {data.feeds.map((feed) => (
                  <li key={feed.name} className="text-sm">
                    <span className="block text-[var(--sussbury-text)]">{feed.name}</span>
                    <span className={`mt-0.5 block text-xs ${!feed.enabled ? muted : feed.ok ? muted : 'text-[var(--sussbury-danger)]'}`}>
                      {!feed.enabled
                        ? `${copy.off}${feed.licence ? ` · ${feed.licence}` : ''}`
                        : feed.ok
                          ? `${new Date(feed.finishedAt ?? Date.now()).toLocaleDateString()} · ${grouped(feed.written)} ${copy.rows}`
                          : feed.finishedAt
                            ? `${copy.failed}${feed.error ? `: ${feed.error}` : ''}`
                            : copy.never}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The chart. Fourteen day slots always exist, so an empty day is drawn as an
// empty slot with its date rather than disappearing; the average is a dashed
// line, two reference values sit on the y axis, the latest day is marked, and
// focusing or tapping a day reads it out. At zero data the frame and its axis
// are still drawn, so the card keeps its shape instead of collapsing.
// ---------------------------------------------------------------------------
function DayChart({
  rows,
  copy,
  muted,
  maxDay,
  average,
  active,
  setActive,
  barsRef,
}: {
  rows: DayRow[];
  copy: Record<string, string>;
  muted: string;
  maxDay: number;
  average: number;
  active: number | null;
  setActive: (value: number | null | ((current: number | null) => number | null)) => void;
  barsRef: MutableRefObject<Array<HTMLButtonElement | null>>;
}) {
  const total = rows.reduce((n, row) => n + row.dangerous + row.safe + row.unknown + row.suspicious, 0);
  const plotHeight = 150;
  // With no data at all the axis still needs a scale that reads like a scale,
  // so an empty chart gets a plain ten rather than a ceiling of one.
  const top = total === 0 ? 10 : Math.max(maxDay, average, 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(top, 1))));
  const steps = [1, 2, 2.5, 5, 10];
  const ceiling = Math.max(1, steps.map((k) => k * magnitude).find((value) => value >= top) ?? top);
  const ticks = Math.min(5, rows.length || 5);
  const step = rows.length > 1 ? Math.max(1, Math.round((rows.length - 1) / (ticks - 1 || 1))) : 1;
  const tickIndexes: number[] = [];
  for (let i = 0; i < rows.length; i += step) tickIndexes.push(i);
  if (rows.length > 0 && tickIndexes[tickIndexes.length - 1] !== rows.length - 1) {
    if (rows.length - 1 - tickIndexes[tickIndexes.length - 1] < step / 2) tickIndexes[tickIndexes.length - 1] = rows.length - 1;
    else tickIndexes.push(rows.length - 1);
  }
  const emptyDays = rows.filter((row) => row.dangerous + row.safe + row.unknown + row.suspicious === 0).length;
  const latestIndex = rows.length - 1;

  return (
    <div className="relative mt-4">
      <div className="flex gap-2">
        <div className="flex w-10 shrink-0 flex-col justify-between pb-5 text-right text-[9px] tabular-nums text-[var(--sussbury-text-muted)]" style={{ height: plotHeight }}>
          <span>{compact(ceiling)}</span>
          <span>{compact(Math.round(ceiling / 2))}</span>
          <span>0</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: plotHeight }}>
            <span className="absolute inset-x-0 top-0 border-t border-dashed border-[var(--sussbury-border)]" />
            <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--sussbury-border)]" />
            {average > 0 && (
              <span
                className="absolute inset-x-0 border-t border-dashed border-[var(--sussbury-accent)]/50"
                style={{ top: `${100 - (average / ceiling) * 100}%` }}
              />
            )}
            <div className="flex h-full items-end gap-1 px-0.5">
              {rows.map((row, index) => {
                const dayTotal = row.dangerous + row.safe + row.unknown + row.suspicious;
                const height = dayTotal === 0 ? 0 : Math.max(2, Math.round((dayTotal / ceiling) * (plotHeight - 10)));
                const parts = [
                  { key: 'dangerous', value: row.dangerous },
                  { key: 'safe', value: row.safe },
                  { key: 'unknown', value: row.unknown },
                  { key: 'suspicious', value: row.suspicious },
                ];
                return (
                  <button
                    key={row.day}
                    ref={(el) => { barsRef.current[index] = el; }}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive((current) => (current === index ? null : current))}
                    onMouseEnter={() => setActive(index)}
                    onMouseLeave={() => setActive((current) => (current === index ? null : current))}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                        event.preventDefault();
                        const next = event.key === 'ArrowRight' ? index + 1 : index - 1;
                        const target = barsRef.current[Math.max(0, Math.min(rows.length - 1, next))];
                        target?.focus();
                      }
                    }}
                    aria-label={`${row.day}: ${row.dangerous} ${copy.dangerous}, ${row.safe} ${copy.safe}, ${row.unknown} ${copy.unknown}`}
                    className="group flex h-full flex-1 flex-col justify-end rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sussbury-accent)]"
                  >
                    <span
                      className="w-full rounded-t-sm bg-[var(--sussbury-border)]"
                      style={{ height: dayTotal === 0 ? 3 : 0, opacity: dayTotal === 0 ? 0.7 : 0 }}
                    />
                    {dayTotal > 0 && (
                      <span className="flex w-full flex-col justify-end" style={{ height }}>
                        {parts.map((part) => (
                          <span
                            key={part.key}
                            style={{
                              height: `${(part.value / dayTotal) * 100}%`,
                              background: VERDICT_COLOURS[part.key as keyof typeof VERDICT_COLOURS],
                              opacity: active === null || active === index ? 1 : 0.45,
                              display: 'block',
                            }}
                          />
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {total === 0 && (
              <p className={`pointer-events-none absolute inset-0 flex items-center justify-center text-sm ${muted}`}>{copy.emptyChart}</p>
            )}
          </div>

          <div className="mt-1 flex items-start justify-between gap-2 border-t border-[var(--sussbury-border)] pt-1">
            {tickIndexes.map((index) => (
              <span key={rows[index]?.day ?? index} className="whitespace-nowrap text-[10px] tabular-nums text-[var(--sussbury-text-muted)]">
                {rows[index] ? new Date(rows[index].day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}
                {index === latestIndex && <span className="ms-1 text-[var(--sussbury-accent)]">·</span>}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className={`text-[11px] tabular-nums ${muted}`}>
          {average > 0 ? copy.average.replace('{n}', grouped(average)) : ''}
        </p>
        {emptyDays > rows.length / 2 && (
          <p className={`text-[11px] ${muted}`}>{copy.emptyRun.replace('{empty}', String(emptyDays)).replace('{total}', String(rows.length))}</p>
        )}
      </div>

      {active !== null && rows[active] && (
        <div className="pointer-events-none absolute inset-x-0 -top-1 flex justify-center">
          <div className="rounded-xl border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] px-3 py-2 text-[11px] shadow-none">
            <p className="tabular-nums text-[var(--sussbury-text)]">
              {new Date(rows[active].day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ·{' '}
              {rows[active].dangerous + rows[active].safe + rows[active].unknown + rows[active].suspicious} {copy.total}
            </p>
            <p className={`mt-0.5 tabular-nums ${muted}`}>
              {rows[active].dangerous} {copy.dangerous} · {rows[active].safe} {copy.safe} · {rows[active].unknown} {copy.unknown}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
