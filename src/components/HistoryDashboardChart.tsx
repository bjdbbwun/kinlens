import { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { ShieldAlert, ShieldCheck, Shield, AlertTriangle, TrendingUp, TrendingDown, Info } from 'lucide-react';

interface HistoryDashboardChartProps {
  history: any[];
  language: string;
  theme: 'light' | 'dark';
}

export function HistoryDashboardChart({ history, language, theme }: HistoryDashboardChartProps) {

  // Group history items by the last 7 days
  const chartData = useMemo(() => {
    const data = [];
    const now = new Date();
    
    const daysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    // Generate the last 7 days from 6 days ago up to today
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(now.getDate() - i);
      d.setHours(0, 0, 0, 0);
      
      const dayIdx = d.getDay();
      const label =  daysEn[dayIdx];
      const dateStr = d.toLocaleDateString( 'en-US', { month: 'numeric', day: 'numeric' });
      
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
  }, [history]);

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
      statusText =  'Idle';
      statusColor = 'text-[var(--sussbury-text-muted)]';
      statusBg = theme === 'dark' ? 'bg-[var(--sussbury-ground)]0/10 border-slate-500/20' : 'bg-[var(--sussbury-ground)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]';
    } else if (hasCriticalThreats) {
      statusText =  'Action Required';
      statusColor = 'text-[var(--sussbury-danger-ink)]';
      statusBg = theme === 'dark' ? 'bg-[var(--sussbury-danger)]/10 border-[var(--sussbury-danger)]/20' : 'bg-[var(--sussbury-danger)]/10 border-[var(--sussbury-danger)]/10 text-[var(--sussbury-danger-ink)]';
    } else if (mediumCount > 0) {
      statusText =  'Active Warning';
      statusColor = 'text-[var(--sussbury-unknown-ink)]';
      statusBg = theme === 'dark' ? 'bg-[var(--sussbury-unknown)]/10 border-[var(--sussbury-unknown)]/20' : 'bg-[var(--sussbury-unknown)]/10 border-[var(--sussbury-unknown)]/10 text-[var(--sussbury-unknown-ink)]';
    } else {
      statusText =  'Fully Protected';
      statusColor = 'text-[var(--sussbury-safe-ink)]';
      statusBg = theme === 'dark' ? 'bg-[var(--sussbury-safe)]/10 border-[var(--sussbury-safe)]/20' : 'bg-[var(--sussbury-safe)]/10 border-[var(--sussbury-safe)]/10 text-[var(--sussbury-safe-ink)]';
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
  }, [history, theme]);

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className={`p-4 rounded-2xl border ${
 theme === 'dark' 
 ? 'bg-[var(--sussbury-surface)]/95 border-[var(--sussbury-border)] text-[var(--sussbury-text)]' 
 : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]'
 }`}>
          <p className={`text-xs ${theme === 'dark' ? 'text-[var(--sussbury-text)]/40' : 'text-[var(--sussbury-text-muted)]'} mb-2`}>{label}</p>
          <div className="space-y-1.5 text-xs font-normal">
            {payload.map((entry: any) => (
              <div key={entry.name} className="flex items-center justify-between gap-6">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                  <span className={theme === 'dark' ? 'text-[var(--sussbury-text)]/70' : 'text-[var(--sussbury-text-muted)]'}>
                    {entry.name === 'High' && ( 'High Threat')}
                    {entry.name === 'Medium' && ( 'Medium Threat')}
                    {entry.name === 'Low' && ( 'Low / Safe Content')}
                  </span>
                </span>
                <span className="text-[var(--sussbury-accent)] font-normal">{entry.value}</span>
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
    <div className={`p-6 md:p-8 rounded-3xl border ${
 theme === 'dark' 
 ? 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)]' 
 : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)] '
 } space-y-6`}>
      
      {/* Header Info */}
      <div className={`flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b pb-6 ${
 theme === 'dark' ? 'border-[var(--sussbury-border)]' : 'border-[var(--sussbury-border)]'
 }`}>
        <div className="space-y-1">
          <span className={`text-[10px] ${theme === 'dark' ? 'text-[var(--sussbury-text)]/30' : 'text-[var(--sussbury-text-muted)]'} block`}>
            { 'Cyber Monitoring Analytics'}
          </span>
          <h3 className={`text-lg font-normal tracking-tight ${theme === 'dark' ? 'text-[var(--sussbury-text)]' : 'text-[var(--sussbury-text)]'}`}>
            { '7-Day Threat Distribution Report'}
          </h3>
        </div>

        <div className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl border font-normal text-xs ${metrics.statusBg}`}>
          <div className={`w-2 h-2 rounded-full animate-pulse ${
 metrics.highCount > 0 ? 'bg-[var(--sussbury-danger)]' : metrics.mediumCount > 0 ? 'bg-[var(--sussbury-unknown)]' : metrics.totalScans > 0 ? 'bg-[var(--sussbury-safe)]' : 'bg-slate-400'
 }`} />
          <span>{ 'Security Status: '}</span>
          <span className={metrics.statusColor}>{metrics.statusText}</span>
        </div>
      </div>

      {/* Grid containing Metrics & Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        
        {/* KPI Mini Sidebar */}
        <div className="lg:col-span-1 space-y-4">
          <div className={`p-4 rounded-2xl border ${
 theme === 'dark' ? 'bg-[var(--sussbury-ground)] border-[var(--sussbury-border)]' : 'bg-[var(--sussbury-ground)] border-[var(--sussbury-border)]'
 }`}>
            <span className={`text-[9px] ${theme === 'dark' ? 'text-[var(--sussbury-text)]/30' : 'text-[var(--sussbury-text-muted)]'} block mb-1`}>
              { 'Total Audited Scans'}
            </span>
            <span className={`text-2xl font-normal ${theme === 'dark' ? 'text-[var(--sussbury-text)]' : 'text-[var(--sussbury-text)]'} tracking-tight`}>
              {metrics.totalScans}
            </span>
          </div>

          <div className={`p-4 rounded-2xl border ${
 theme === 'dark' ? 'bg-[var(--sussbury-danger)]/5 border-[var(--sussbury-danger)]/10 text-[var(--sussbury-danger-ink)]' : 'bg-[var(--sussbury-danger)]/10 border-[var(--sussbury-danger)]/10 text-[var(--sussbury-danger-ink)]'
 } flex items-center justify-between`}>
            <div>
              <span className={`text-[9px] block mb-1 ${theme === 'dark' ? 'text-[var(--sussbury-danger-ink)]' : 'text-[var(--sussbury-danger-ink)]'}`}>
                { 'High Threats'}
              </span>
              <span className="text-xl font-normal tracking-tight">{metrics.highCount}</span>
            </div>
            <ShieldAlert className="w-5 h-5 opacity-40 shrink-0" />
          </div>

          <div className={`p-4 rounded-2xl border ${
 theme === 'dark' ? 'bg-[var(--sussbury-unknown)]/5 border-[var(--sussbury-unknown)]/10 text-[var(--sussbury-unknown-ink)]' : 'bg-[var(--sussbury-unknown)]/10 border-[var(--sussbury-unknown)]/10 text-[var(--sussbury-unknown-ink)]'
 } flex items-center justify-between`}>
            <div>
              <span className={`text-[9px] block mb-1 ${theme === 'dark' ? 'text-[var(--sussbury-unknown-ink)]' : 'text-[var(--sussbury-unknown-ink)]'}`}>
                { 'Medium Alerts'}
              </span>
              <span className="text-xl font-normal tracking-tight">{metrics.mediumCount}</span>
            </div>
            <Info className="w-5 h-5 opacity-40 shrink-0" />
          </div>

          <div className={`p-4 rounded-2xl border ${
 theme === 'dark' ? 'bg-[var(--sussbury-accent)]/5 border-[var(--sussbury-accent)]/10 text-[var(--sussbury-accent)]' : 'bg-[var(--sussbury-accent)]/50 border-[var(--sussbury-accent)] text-[var(--sussbury-accent)]'
 } flex items-center justify-between`}>
            <div>
              <span className={`text-[9px] block mb-1 ${theme === 'dark' ? 'text-[var(--sussbury-accent)]/50' : 'text-[var(--sussbury-accent)]/60'}`}>
                { 'Safe / Low Risk'}
              </span>
              <span className="text-xl font-normal tracking-tight">{metrics.lowCount}</span>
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
                    stroke={theme === 'dark' ? 'rgba(255, 255, 255, 0.05)' : '#e2e8f0'} 
                  />
                  <XAxis 
                    dataKey="shortLabel" 
                    tickLine={false}
                    axisLine={false}
                    stroke={theme === 'dark' ? 'rgba(255, 255, 255, 0.4)' : '#64748b'}
                    tick={{ fontSize: 10, fontWeight: 'bold', fontFamily: 'monospace' }}
                  />
                  <YAxis 
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    stroke={theme === 'dark' ? 'rgba(255, 255, 255, 0.4)' : '#64748b'}
                    tick={{ fontSize: 10, fontWeight: 'bold', fontFamily: 'monospace' }}
                  />
                  <Tooltip 
                    content={<CustomTooltip />}
                    cursor={{ fill: theme === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.02)' }} 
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
                    fill="#687383" 
                    radius={[4, 4, 0, 0]} 
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className={`h-[240px] w-full border-2 border-dashed ${
 theme === 'dark' ? 'border-[var(--sussbury-border)] bg-[var(--sussbury-ground)]' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-ground)]'
 } rounded-2xl flex flex-col items-center justify-center text-center p-6 space-y-3`}>
              <div className={`p-3 rounded-full ${theme === 'dark' ? 'bg-[var(--sussbury-ground)]' : 'bg-[var(--sussbury-ground)]'}`}>
                <Shield className={`w-6 h-6 ${theme === 'dark' ? 'text-[var(--sussbury-text)]/30' : 'text-[var(--sussbury-text-muted)]'}`} />
              </div>
              <div>
                <p className={`text-xs font-normal ${theme === 'dark' ? 'text-[var(--sussbury-text)]/60' : 'text-[var(--sussbury-text)]'}`}>
                  { 'Pending Threat Analysis Scan'}
                </p>
                <p className={`text-[10px] ${theme === 'dark' ? 'text-[var(--sussbury-text)]/30' : 'text-[var(--sussbury-text-muted)]'} mt-1`}>
                  { 'Analyze any suspicious email or SMS to populate daily safety telemetry diagnostics.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
