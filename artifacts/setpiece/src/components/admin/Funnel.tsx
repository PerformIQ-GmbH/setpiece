import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { FunnelCounts, FunnelPeriod } from '@/lib/platform-admin';

const periods: [FunnelPeriod, string][] = [['days30', '30 Tage'], ['days90', '90 Tage'], ['all', 'Alle']];
const steps: [Exclude<keyof FunnelCounts, 'verified'>, string][] = [
  ['registered', 'Registriert'], ['team', 'Team erstellt'], ['setPiece', 'Ersten Standard erstellt'],
  ['link', 'Link mit Spielern geteilt'], ['quiz', 'Erstes Quiz gelöst'],
];

export function Funnel({ funnel }: { funnel: Record<FunnelPeriod, FunnelCounts> }) {
  const [period, setPeriod] = useState<FunnelPeriod>('days90');
  const counts = funnel[period];
  const total = counts.registered;
  const share = (value: number) => (total ? Math.round((value / total) * 100) : 0);
  const rows = steps.map(([key, label], index) => ({
    key, label, count: counts[key], lost: index ? counts[steps[index - 1][0]] - counts[key] : 0,
  }));
  const worst = rows.reduce((a, b) => (b.lost > a.lost ? b : a));

  return <div className="space-y-4 rounded-xl border border-border bg-card p-4">
    <div role="group" aria-label="Registriert in den letzten" className="flex flex-wrap gap-2">
      {periods.map(([value, label]) => <Button key={value} type="button" size="sm" className="min-h-11 sm:min-h-9"
        variant={value === period ? 'default' : 'outline'} aria-pressed={value === period} onClick={() => setPeriod(value)}>{label}</Button>)}
    </div>
    {total === 0 ? <p className="text-sm text-muted-foreground">In diesem Zeitraum hat sich kein Trainer registriert.</p> : <>
      <ol className="space-y-3">
        {rows.map(row => <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium">{row.label}</span>
            <span className="shrink-0 tabular-nums"><strong>{row.count.toLocaleString('de-CH')}</strong> <span className="text-muted-foreground">· {share(row.count)} %</span></span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-secondary" aria-hidden="true"><div className="h-2 rounded-full bg-primary" style={{ width: `${share(row.count)}%` }} /></div>
          {row.lost > 0 && <p className={`mt-1 text-xs ${row === worst ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
            {row.lost.toLocaleString('de-CH')} {row.lost === 1 ? 'Trainer kam' : 'Trainer kamen'} nicht bis hier{row === worst ? ' · grösster Abbruch' : ''}
          </p>}
        </li>)}
      </ol>
      <p className="text-xs text-muted-foreground">E-Mail bestätigt: {counts.verified.toLocaleString('de-CH')} von {total.toLocaleString('de-CH')}. Die App ist auch ohne Bestätigung nutzbar.</p>
    </>}
  </div>;
}
