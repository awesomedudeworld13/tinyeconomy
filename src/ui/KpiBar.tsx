import type { Metrics } from '../sim/types';

export interface KpiBarProps {
  metrics: Metrics[];
}

function formatElapsed(tick: number): string {
  const years = Math.floor(tick / 12);
  const months = tick % 12;
  return `${years}y ${months}m`;
}

function unemploymentClass(rate: number): string {
  if (rate < 0.05) return 'text-good';
  if (rate < 0.15) return 'text-warn';
  return 'text-bad';
}

export function KpiBar(props: KpiBarProps) {
  const latest = props.metrics[props.metrics.length - 1];

  return (
    <div className="kpi-bar">
      <div className="kpi-tile">
        <span className="kpi-label">Time elapsed</span>
        <span className="kpi-value">{latest ? formatElapsed(latest.tick) : '0y 0m'}</span>
      </div>
      <div className="kpi-tile">
        <span className="kpi-label">Nominal GDP</span>
        <span className="kpi-value">{latest ? `$${latest.gdp.toFixed(0)}` : '—'}</span>
      </div>
      <div className="kpi-tile">
        <span className="kpi-label">Avg. monthly wage</span>
        <span className="kpi-value text-info">{latest ? `$${latest.avgWage.toFixed(2)}` : '—'}</span>
      </div>
      <div className="kpi-tile">
        <span className="kpi-label">Unemployment</span>
        <span className={`kpi-value ${latest ? unemploymentClass(latest.unemployment) : ''}`}>
          {latest ? `${(latest.unemployment * 100).toFixed(1)}%` : '—'}
        </span>
      </div>
    </div>
  );
}
