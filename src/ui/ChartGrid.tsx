import { useMemo, useState } from 'react';
import {
  ComposedChart,
  Line,
  Scatter,
  ReferenceLine,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { Metrics } from '../sim/types';

export interface RunSnapshot {
  id: number;
  metrics: Metrics[];
}

export interface ShockMarker {
  tick: number;
  label: string;
}

export interface ChartGridProps {
  metrics: Metrics[];
  snapshots: RunSnapshot[];
  shockMarkers: ShockMarker[];
  /** 'compact' shows the 3 headline charts with no window slider, for the Overview page. */
  variant?: 'compact' | 'full';
}

const WINDOW_SIZE = 600;
const SNAPSHOT_COLORS = ['#f59e0b', '#38bdf8', '#a78bfa'];
const LIVE_COLOR = '#22c55e';
const DANGER_COLOR = '#ef4444';
const WARN_COLOR = '#f59e0b';
const SHOCK_COLOR = '#a78bfa';

type Row = Record<string, number | undefined> & { tick: number };

function buildRows(liveWindow: Metrics[], snapshots: RunSnapshot[]): Row[] {
  const snapMaps = snapshots.map((s) => new Map(s.metrics.map((m) => [m.tick, m])));
  return liveWindow.map((m) => {
    const row: Row = {
      tick: m.tick,
      live_realGdp: m.realGdp,
      live_inflation: m.inflation * 100,
      live_unemployment: m.unemployment * 100,
      live_policyRate: m.policyRate * 100,
      live_totalCredit: m.totalCredit,
      live_giniWealth: m.giniWealth,
      live_bankFailureMarker: m.bankFailuresThisTick > 0 ? 1 : undefined,
      live_bankruptcyDot_realGdp: m.bankruptciesThisTick > 0 ? m.realGdp : undefined,
    };
    snapMaps.forEach((map, i) => {
      const sm = map.get(m.tick);
      if (!sm) return;
      row[`snap${i}_realGdp`] = sm.realGdp;
      row[`snap${i}_inflation`] = sm.inflation * 100;
      row[`snap${i}_unemployment`] = sm.unemployment * 100;
      row[`snap${i}_policyRate`] = sm.policyRate * 100;
      row[`snap${i}_totalCredit`] = sm.totalCredit;
      row[`snap${i}_giniWealth`] = sm.giniWealth;
    });
    return row;
  });
}

function MetricChart(props: {
  title: string;
  rows: Row[];
  dataKeyBase: string;
  snapshotCount: number;
  referenceLine?: number;
  bankFailureMarkers?: boolean;
  bankruptcyDots?: boolean;
  shockMarkers: ShockMarker[];
  formatValue?: (v: number) => string;
}) {
  const { rows, dataKeyBase, snapshotCount } = props;
  const failureTicks = props.bankFailureMarkers
    ? rows.filter((r) => r.live_bankFailureMarker === 1).map((r) => r.tick)
    : [];
  const windowStart = rows[0]?.tick ?? 0;
  const windowEnd = rows[rows.length - 1]?.tick ?? 0;
  const visibleShocks = props.shockMarkers.filter((s) => s.tick >= windowStart && s.tick <= windowEnd);
  const latest = rows[rows.length - 1]?.[`live_${dataKeyBase}`];
  const format = props.formatValue ?? ((v: number) => v.toFixed(1));

  return (
    <div className="chart-card">
      <div className="chart-card-header">
        <h3>{props.title}</h3>
        {latest !== undefined && <span className="chart-card-value">{format(latest)}</span>}
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={rows} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="tick" tick={{ fontSize: 10 }} stroke="var(--chart-axis)" />
          <YAxis tick={{ fontSize: 10 }} stroke="var(--chart-axis)" width={40} />
          <Tooltip
            contentStyle={{ background: 'var(--panel)', border: '1px solid var(--border)', fontSize: 12 }}
            labelFormatter={(tick) => `tick ${tick}`}
          />
          {props.referenceLine !== undefined && (
            <ReferenceLine y={props.referenceLine} stroke="var(--chart-axis)" strokeDasharray="2 2" />
          )}
          {failureTicks.map((t) => (
            <ReferenceLine key={`fail-${t}`} x={t} stroke={DANGER_COLOR} strokeOpacity={0.6} />
          ))}
          {visibleShocks.map((s) => (
            <ReferenceLine
              key={`shock-${s.tick}-${s.label}`}
              x={s.tick}
              stroke={SHOCK_COLOR}
              strokeOpacity={0.7}
              strokeDasharray="3 2"
              label={{ value: s.label, position: 'insideTopLeft', fontSize: 9, fill: SHOCK_COLOR }}
            />
          ))}
          <Line
            type="monotone"
            dataKey={`live_${dataKeyBase}`}
            stroke={LIVE_COLOR}
            dot={false}
            strokeWidth={1.5}
            isAnimationActive={false}
            connectNulls
          />
          {props.bankruptcyDots && (
            <Scatter dataKey="live_bankruptcyDot_realGdp" fill={WARN_COLOR} line={false} shape="circle" />
          )}
          {Array.from({ length: snapshotCount }).map((_, i) => (
            <Line
              key={i}
              type="monotone"
              dataKey={`snap${i}_${dataKeyBase}`}
              stroke={SNAPSHOT_COLORS[i % SNAPSHOT_COLORS.length]}
              strokeDasharray="4 4"
              dot={false}
              strokeWidth={1.25}
              isAnimationActive={false}
              connectNulls
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartGrid(props: ChartGridProps) {
  const compact = props.variant === 'compact';
  const maxOffset = compact ? 0 : Math.max(0, props.metrics.length - WINDOW_SIZE);
  const [windowOffset, setWindowOffset] = useState(0);
  const clampedOffset = Math.min(windowOffset, maxOffset);

  const liveWindow = useMemo(() => {
    const end = props.metrics.length - clampedOffset;
    const start = Math.max(0, end - WINDOW_SIZE);
    return props.metrics.slice(start, end);
  }, [props.metrics, clampedOffset]);

  const rows = useMemo(() => buildRows(liveWindow, props.snapshots), [liveWindow, props.snapshots]);
  const snapshotCount = props.snapshots.length;

  return (
    <div className="chart-grid">
      {maxOffset > 0 && (
        <div className="chart-window">
          <span>
            ticks {liveWindow[0]?.tick ?? 0}–{liveWindow[liveWindow.length - 1]?.tick ?? 0} of{' '}
            {props.metrics[props.metrics.length - 1]?.tick ?? 0}
          </span>
          <input
            type="range"
            min={0}
            max={maxOffset}
            value={clampedOffset}
            onChange={(e) => setWindowOffset(Number(e.target.value))}
          />
        </div>
      )}
      <MetricChart
        title="Real GDP"
        rows={rows}
        dataKeyBase="realGdp"
        snapshotCount={snapshotCount}
        shockMarkers={props.shockMarkers}
        bankruptcyDots
        bankFailureMarkers
        formatValue={(v) => v.toFixed(0)}
      />
      <MetricChart
        title="Inflation %"
        rows={rows}
        dataKeyBase="inflation"
        snapshotCount={snapshotCount}
        shockMarkers={props.shockMarkers}
        referenceLine={2}
        formatValue={(v) => `${v.toFixed(2)}%`}
      />
      <MetricChart
        title="Unemployment %"
        rows={rows}
        dataKeyBase="unemployment"
        snapshotCount={snapshotCount}
        shockMarkers={props.shockMarkers}
        formatValue={(v) => `${v.toFixed(1)}%`}
      />
      {!compact && (
        <>
          <MetricChart
            title="Policy rate %"
            rows={rows}
            dataKeyBase="policyRate"
            snapshotCount={snapshotCount}
            shockMarkers={props.shockMarkers}
            formatValue={(v) => `${v.toFixed(2)}%`}
          />
          <MetricChart
            title="Total credit"
            rows={rows}
            dataKeyBase="totalCredit"
            snapshotCount={snapshotCount}
            shockMarkers={props.shockMarkers}
            formatValue={(v) => v.toFixed(0)}
          />
          <MetricChart
            title="Gini (wealth)"
            rows={rows}
            dataKeyBase="giniWealth"
            snapshotCount={snapshotCount}
            shockMarkers={props.shockMarkers}
            formatValue={(v) => v.toFixed(3)}
          />
        </>
      )}
    </div>
  );
}
