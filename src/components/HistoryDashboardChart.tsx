import { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { ShieldAlert, ShieldCheck, Shield, Info } from 'lucide-react';

interface HistoryDashboardChartProps {
  history: any[];
  language: string;
  theme: 'light' | 'dark';
}

// The words on this panel say what the panel is: the checks this person ran,
// and what came out of them. It is not a security console, so it does not use
// the vocabulary of one.
const COPY: Record<'ar' | 'en', {
  eyebrow: string;
  title: string;
  total: string;
  high: string;
  medium: string;
  low: string;
  statusLabel: string;
  statusIdle: string;
  statusDanger: string;
  statusWarning: string;
  statusSafe: string;
  emptyTitle: string;
  emptyBody: string;
  days: string[];
}> = {
  ar: {
    eyebrow: 'السجل',
    title: 'شنو فحصت هاد السيمانة',
    total: 'الفحوصات',
    high: 'خطر',
    medium: 'مشبوه',
    low: 'سالم',
    statusLabel: 'الحال',
    statusIdle: 'ما زال ما فحصتي والو',
    statusDanger: 'كاين خطر',
    statusWarning: 'كاين مشبوه',
    statusSafe: 'كلشي سالم',
    emptyTitle: 'ما زال ما فحصتي حتى حاجة',
    emptyBody: 'لصق رسالة ولا رابط فوق، وغادي يبان هنا شحال من حاجة فحصتي وشنو طلع فيها.',
    days: ['حد', 'تن', 'تل', 'أر', 'خم', 'جم', 'سب'],
  },
  en: {
    eyebrow: 'History',
    title: 'What you checked this week',
    total: 'Checks',
    high: 'Dangerous',
    medium: 'Suspicious',
    low: 'Safe',
    statusLabel: 'Status',
    statusIdle: 'Nothing checked yet',
    statusDanger: 'Something dangerous',
    statusWarning: 'Something suspicious',
    statusSafe: 'All clear',
    emptyTitle: 'Nothing checked yet',
    emptyBody: 'Paste a message or a link above, and what you checked and what came of it shows up here.',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  },
};

export function HistoryDashboardChart({ history, language, theme }: HistoryDashboardChartProps) {
  const ar = language === 'Arabic';
  const t = ar ? COPY.ar : COPY.en;

  // Group history items by the last 7 days
  const chartData = useMemo(() => {
    const data = [];
    const now = new Date();

    // Generate the last 7 days from 6 days ago up to today
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(now.getDate() - i);
      d.setHours(0, 0, 0, 0);

      const dayIdx = d.getDay();
      const label = t.days[dayIdx];
      const dateStr = d.toLocaleDateString('en-GB', { month: 'numeric', day: 'numeric' });

      data.push({
        date: d,
        name: `${label} (${dateStr})`,
        shortLabel: label,
        High: 0,
        Medium: 0,
        Low: 0,
      });
    }

    // Fill counting distribution from history logs
    history.forEach((item: any) => {
      const itemDate = new Date(item.timestamp);
      const matchedDay = data.find(day => {
        return itemDate.getDate() === day.date.getDate() &&
               itemDate.getMonth() === day.date.getMonth() &&
               itemDate.getFullYear() === day.date.getFullYear();
      });

      if (matchedDay) {
        if (item.risk === 'High') matchedDay.High += 1;
        else if (item.risk === 'Medium') matchedDay.Medium += 1;
        else if (item.risk === 'Low') matchedDay.Low += 1;
      }
    });

    return data;
  }, [history, t]);

  // Calculate high-level summary metrics
  const metrics = useMemo(() => {
    let totalScans = history.length;
    let highCount = 0;
    let mediumCount = 0;
    let lowCount = 0;

    history.forEach((item: any) => {
      if (item.risk === 'High') highCount++;
      else if (item.risk === 'Medium') mediumCount++;
      else if (item.risk === 'Low') lowCount++;
    });

    const hasCriticalThreats = highCount > 0;

    let statusText = '';
    let statusColor = '';
    let statusBg = '';

    if (totalScans === 0) {
      statusText = t.statusIdle;
      statusColor = 'text-[var(--sussbury-text-muted)]';
      statusBg = 'bg-[var(--sussbury-ground)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]';
    } else if (hasCriticalThreats) {
      statusText = t.statusDanger;
      statusColor = 'text-[var(--sussbury-danger-ink)]';
      statusBg = 'bg-[var(--sussbury-danger)]/10 border-[var(--sussbury-danger)]/10 text-[var(--sussbury-danger-ink)]';
    } else if (mediumCount > 0) {
      statusText = t.statusWarning;
      statusColor = 'text-[var(--sussbury-unknown-ink)]';
      statusBg = 'bg-[var(--sussbury-unknown)]/10 border-[var(--sussbury-unknown)]/10 text-[var(--sussbury-unknown-ink)]';
    } else {
      statusText = t.statusSafe;
      statusColor = 'text-[var(--sussbury-safe-ink)]';
      statusBg = 'bg-[var(--sussbury-safe)]/10 border-[var(--sussbury-safe)]/10 text-[var(--sussbury-safe-ink)]';
    }

    return {
      totalScans,
      highCount,
      mediumCount,
      lowCount,
      statusText,
      statusColor,
      statusBg,
    };
  }, [history, t]);

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className={`p-4 rounded-2xl border bg-[var(--sussbury-surface)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]`}>
          <p className={`text-xs text-[var(--sussbury-text-muted)] mb-2`}>{label}</p>
          <div className="space-y-1.5 text-xs font-normal">
            {payload.map((entry: any) => (
              <div key={entry.name} className="flex items-center justify-between gap-6">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                  <span className="text-[var(--sussbury-text-muted)]">
                    {entry.name === 'High' && t.high}
                    {entry.name === 'Medium' && t.medium}
                    {entry.name === 'Low' && t.low}
                  </span>
                </span>
                <span className="text-[var(--sussbury-text)] font-normal tabular-nums">{entry.value}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return null;
  };

  const hasData = metrics.totalScans > 0;

  return (
    <div className={`p-6 md:p-8 rounded-3xl border bg-[var(--sussbury-surface)] border-[var(--sussbury-border)] space-y-6`}>

      {/* Header Info */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-[var(--sussbury-border)] pb-6">
        <div className="space-y-1">
          <span className={`text-[10px] text-[var(--sussbury-text-muted)] block`}>
            {t.eyebrow}
          </span>
          <h3 className={`text-lg font-normal tracking-tight text-[var(--sussbury-text)]`}>
            {t.title}
          </h3>
        </div>

        <div className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl border font-normal text-xs ${metrics.statusBg}`}>
          <div className={`w-2 h-2 rounded-full ${
            metrics.highCount > 0 ? 'bg-[var(--sussbury-danger)]' : metrics.mediumCount > 0 ? 'bg-[var(--sussbury-unknown)]' : metrics.totalScans > 0 ? 'bg-[var(--sussbury-safe)]' : 'bg-[var(--sussbury-text-muted)]'
          }`} />
          <span>{t.statusLabel}: </span>
          <span className={metrics.statusColor}>{metrics.statusText}</span>
        </div>
      </div>

      {/* Grid containing Metrics & Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">

        {/* KPI Mini Sidebar */}
        <div className="lg:col-span-1 space-y-4">
          <div className={`p-4 rounded-2xl border bg-[var(--sussbury-ground)] border-[var(--sussbury-border)]`}>
            <span className={`text-[9px] text-[var(--sussbury-text-muted)] block mb-1`}>
              {t.total}
            </span>
            <span className={`text-2xl font-normal text-[var(--sussbury-text)] tracking-tight tabular-nums`}>
              {metrics.totalScans}
            </span>
          </div>

          <div className={`p-4 rounded-2xl border bg-[var(--sussbury-danger)]/10 border-[var(--sussbury-danger)]/10 text-[var(--sussbury-danger-ink)] flex items-center justify-between`}>
            <div>
              <span className={`text-[9px] block mb-1 text-[var(--sussbury-danger-ink)]`}>
                {t.high}
              </span>
              <span className="text-xl font-normal tracking-tight tabular-nums">{metrics.highCount}</span>
            </div>
            <ShieldAlert className="w-5 h-5 opacity-40 shrink-0" />
          </div>

          <div className={`p-4 rounded-2xl border bg-[var(--sussbury-unknown)]/10 border-[var(--sussbury-unknown)]/10 text-[var(--sussbury-unknown-ink)] flex items-center justify-between`}>
            <div>
              <span className={`text-[9px] block mb-1 text-[var(--sussbury-unknown-ink)]`}>
                {t.medium}
              </span>
              <span className="text-xl font-normal tracking-tight tabular-nums">{metrics.mediumCount}</span>
            </div>
            <Info className="w-5 h-5 opacity-40 shrink-0" />
          </div>

          <div className={`p-4 rounded-2xl border bg-[var(--sussbury-safe)]/10 border-[var(--sussbury-safe)]/10 text-[var(--sussbury-safe-ink)] flex items-center justify-between`}>
            <div>
              <span className={`text-[9px] block mb-1 text-[var(--sussbury-safe-ink)]`}>
                {t.low}
              </span>
              <span className="text-xl font-normal tracking-tight tabular-nums">{metrics.lowCount}</span>
            </div>
            <ShieldCheck className="w-5 h-5 opacity-40 shrink-0" />
          </div>
        </div>

        {/* Bar Chart Panel */}
        <div className="lg:col-span-3 flex flex-col justify-center">
          {hasData ? (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={theme === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#E2E3DC'}
                  />
                  <XAxis
                    dataKey="shortLabel"
                    tickLine={false}
                    axisLine={false}
                    stroke={theme === 'dark' ? 'rgba(255, 255, 255, 0.4)' : '#5A6473'}
                    tick={{ fontSize: 10, fontWeight: 'normal' }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    stroke={theme === 'dark' ? 'rgba(255, 255, 255, 0.4)' : '#5A6473'}
                    tick={{ fontSize: 10, fontWeight: 'normal' }}
                  />
                  <Tooltip
                    content={<CustomTooltip />}
                    cursor={{ fill: theme === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(16,28,44,0.03)' }}
                  />
                  <Bar
                    dataKey="High"
                    name="High"
                    fill="#D94B4B"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Medium"
                    name="Medium"
                    fill="#DDAA45"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Low"
                    name="Low"
                    fill="#A8D96C"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className={`h-[240px] w-full border-2 border-dashed border-[var(--sussbury-border)] bg-[var(--sussbury-ground)] rounded-2xl flex flex-col items-center justify-center text-center p-6 space-y-3`}>
              <div className={`p-3 rounded-full bg-[var(--sussbury-surface)]`}>
                <Shield className={`w-6 h-6 text-[var(--sussbury-text-muted)]`} />
              </div>
              <div>
                <p className={`text-xs font-normal text-[var(--sussbury-text)]`}>
                  {t.emptyTitle}
                </p>
                <p className={`text-[10px] text-[var(--sussbury-text-muted)] mt-1`}>
                  {t.emptyBody}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
