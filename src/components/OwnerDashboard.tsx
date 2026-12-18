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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
    reports: 'Reports per day',
    empty: 'Not enough data yet.',
    emptyChart: 'No checks in this range yet. The chart will fill as links are checked.',
    emptyBrands: 'No brand imitations recorded this week.',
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
    reports: 'التبليغات يومياً',
    empty: 'لا توجد بيانات كافية بعد.',
    emptyChart: 'لا توجد فحوص في هذه المدة. سيمتلئ الرسم مع فحص الروابط.',
    emptyBrands: 'لم يُسجَّل انتحال علامة هذا الأسبوع.',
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
    reports: 'Signalements par jour',
    empty: "Pas encore assez de données.",
    emptyChart: 'Aucune vérification sur cette période. Le graphique se remplira au fil des vérifications.',
    emptyBrands: 'Aucune imitation de marque enregistrée cette semaine.',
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
    reports: 'Denuncias por día',
    empty: 'Todavía no hay datos suficientes.',
    emptyChart: 'No hay comprobaciones en este periodo. El gráfico se llenará con las comprobaciones.',
    emptyBrands: 'No se ha registrado ninguna imitación de marca esta semana.',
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
    reports: 'Meldungen pro Tag',
    empty: 'Noch nicht genug Daten.',
    emptyChart: 'In diesem Zeitraum keine Prüfungen. Das Diagramm füllt sich mit den Prüfungen.',
    emptyBrands: 'Diese Woche keine Markennachahmung erfasst.',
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
    reports: 'Meldingen per dag',
    empty: 'Nog niet genoeg gegevens.',
    emptyChart: 'Geen controles in deze periode. De grafiek vult zich met de controles.',
    emptyBrands: 'Deze week geen merknabootsing vastgelegd.',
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

interface Props {
  language: string;
  dark: boolean;
}

export function OwnerDashboard({ language, dark }: Props) {
  const copy = COPY[langOf(language)];
  const rtl = langOf(language) === 'ar';
  const [days, setDays] = useState(14);
  const [data, setData] = useState<DashboardData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'forbidden' | 'error'>('loading');
  const [brand, setBrand] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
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

  const surface = 'rounded-2xl border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] p-5';
  const muted = 'text-[var(--sussbury-text-muted)]';

  return (
    <div className="space-y-5" dir={rtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl text-[var(--sussbury-text)]">{copy.title}</h1>
        <div className="flex items-center gap-1 rounded-xl border border-[var(--sussbury-border)] p-1">
          {[7, 14, 30].map((value) => (
            <button
              key={value}
              onClick={() => setDays(value)}
              aria-pressed={days === value}
              className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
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
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={surface}>
              <p className={`text-xs ${muted}`}>{copy.danger}</p>
              <p className="mt-1 text-3xl text-[var(--sussbury-text)]">
                {totals.all === 0 ? '—' : `${Math.round((totals.dangerous / totals.all) * 100)}%`}
              </p>
              <p className={`mt-1 text-xs ${muted}`}>
                {direction.delta === null ? copy.noEarlier : `${direction.word} (${direction.delta > 0 ? '+' : ''}${direction.delta}%)`}
              </p>
            </div>
            <div className={surface}>
              <p className={`text-xs ${muted}`}>{copy.checks}</p>
              <p className="mt-1 text-3xl text-[var(--sussbury-text)]">{totals.all}</p>
              <p className={`mt-1 text-xs ${muted}`}>
                {data.daily.length} {copy.days}
              </p>
            </div>
          </div>

          <section className={surface} aria-label={copy.chartTitle}>
            <p className={`mb-3 text-xs ${muted}`}>{copy.chartTitle}</p>
            {totals.all === 0 ? (
              <p className={`text-sm ${muted}`}>{copy.emptyChart}</p>
            ) : (
              <div className="flex items-end gap-1 px-0.5" style={{ height: 140 }}>
                {data.daily.map((row, index) => {
                  const total = row.dangerous + row.safe + row.unknown + row.suspicious;
                  const height = total === 0 ? 0 : Math.max(2, Math.round((total / maxDay) * 120));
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
                          const target = barsRef.current[Math.max(0, Math.min(data.daily.length - 1, next))];
                          target?.focus();
                        }
                      }}
                      aria-label={`${row.day}: ${row.dangerous} ${copy.dangerous}, ${row.safe} ${copy.safe}, ${row.unknown} ${copy.unknown}`}
                      className="flex flex-1 flex-col justify-end rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sussbury-accent)]"
                      style={{ height: '100%' }}
                    >
                      <span className="flex w-full flex-col justify-end" style={{ height }}>
                        {parts.map((part) => (
                          <span
                            key={part.key}
                            style={{
                              height: total === 0 ? 0 : `${(part.value / total) * 100}%`,
                              background: VERDICT_COLOURS[part.key as keyof typeof VERDICT_COLOURS],
                              opacity: active === null || active === index ? 1 : 0.45,
                              display: 'block',
                            }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {totals.all > 0 && (
              <div className="mt-1 flex items-start justify-between gap-2 border-t border-[var(--sussbury-border)] pt-1">
                {(() => {
                  const ticks = Math.min(5, data.daily.length);
                  const step = Math.max(1, Math.round((data.daily.length - 1) / (ticks - 1 || 1)));
                  const picked: number[] = [];
                  for (let i = 0; i < data.daily.length; i += step) picked.push(i);
                  const last = data.daily.length - 1;
                  if (picked[picked.length - 1] !== last) {
                    if (last - picked[picked.length - 1] < step / 2) picked[picked.length - 1] = last;
                    else picked.push(last);
                  }
                  return picked.map((index) => (
                    <span
                      key={data.daily[index].day}
                      className="whitespace-nowrap text-[10px] text-[var(--sussbury-text-muted)]"
                    >
                      {new Date(data.daily[index].day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                    </span>
                  ));
                })()}
              </div>
            )}
            {totals.all > 0 && data.daily.filter((row) => row.dangerous + row.safe + row.unknown + row.suspicious === 0).length > data.daily.length / 2 && (
              <p className={`mt-2 text-xs ${muted}`}>
                {copy.sparse
                  .replace('{empty}', String(data.daily.filter((row) => row.dangerous + row.safe + row.unknown + row.suspicious === 0).length))
                  .replace('{total}', String(data.daily.length))}
              </p>
            )}
            {active !== null && data.daily[active] && (
              <p className="mt-3 text-xs text-[var(--sussbury-text)]">
                {data.daily[active].day} · {data.daily[active].dangerous} {copy.dangerous} · {data.daily[active].safe}{' '}
                {copy.safe} · {data.daily[active].unknown} {copy.unknown}
              </p>
            )}
          </section>

          <section className={surface}>
            <p className={`mb-3 text-xs ${muted}`}>{copy.brands}</p>
            {data.brands.length === 0 ? (
              <p className={`text-sm ${muted}`}>{copy.emptyBrands}</p>
            ) : (
              <ul className="space-y-2">
                {data.brands.map((row) => (
                  <li key={row.brand}>
                    <button
                      onClick={() => setBrand(row.brand)}
                      className="flex w-full items-center justify-between text-sm text-[var(--sussbury-text)] hover:text-[var(--sussbury-accent)]"
                    >
                      <span>{row.brand}</span>
                      <span className={muted}>{row.n}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={surface}>
            <p className={`mb-3 text-xs ${muted}`}>{copy.targets}</p>
            {data.targets.length === 0 ? (
              <p className={`text-sm ${muted}`}>{copy.emptyTargets}</p>
            ) : (
              <ul className="space-y-2">
                {data.targets.map((row) => (
                  <li key={row.value} className="flex items-center justify-between text-sm">
                    <span dir="ltr" className="text-[var(--sussbury-text)]">{row.value}</span>
                    <span className={muted}>{row.n}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={surface}>
            <p className={`mb-3 text-xs ${muted}`}>{copy.reports}</p>
            {data.reportsDaily.every((row) => row.n === 0) ? (
              <p className={`text-sm ${muted}`}>{copy.emptyReports}</p>
            ) : (
              <div className="flex items-end gap-1" style={{ height: 60 }}>
                {data.reportsDaily.map((row) => {
                  const max = Math.max(1, ...data.reportsDaily.map((r) => r.n));
                  return (
                    <span
                      key={row.day}
                      title={`${row.day}: ${row.n}`}
                      style={{
                        flex: 1,
                        height: Math.max(2, Math.round((row.n / max) * 56)),
                        background: 'var(--sussbury-accent)',
                      }}
                    />
                  );
                })}
              </div>
            )}
          </section>

          {data.alerts && data.alerts.length > 0 && (
            <section className="rounded-lg border border-[var(--sussbury-danger)]/40 bg-[var(--sussbury-danger)]/5 p-4">
              <p className="mb-2 text-sm font-medium text-[var(--sussbury-danger)]">{copy.feedAlert}</p>
              <ul className="space-y-1">
                {data.alerts.map((alert) => (
                  <li key={`${alert.source}-${alert.at}`} className={`text-xs ${muted}`}>
                    {alert.source} · {alert.message} · {new Date(alert.at).toLocaleDateString()}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={surface}>
            <p className={`mb-3 text-xs ${muted}`}>{copy.feeds}</p>
            <ul className="space-y-2">
              {data.feeds.map((feed) => (
                <li key={feed.name} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-[var(--sussbury-text)]">{feed.name}</span>
                  <span className={!feed.enabled ? muted : feed.ok ? muted : 'text-[var(--sussbury-danger)]'}>
                    {!feed.enabled
                      ? `${copy.off}${feed.licence ? ` · ${feed.licence}` : ''}`
                      : feed.ok
                        ? `${new Date(feed.finishedAt ?? Date.now()).toLocaleDateString()} · ${feed.written} ${copy.rows}`
                        : feed.finishedAt
                          ? `${copy.failed}${feed.error ? `: ${feed.error}` : ''}`
                          : copy.never}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
