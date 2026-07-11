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

export interface ChartGridProps {
  metrics: Metrics[];
  snapshots: RunSnapshot[];
}

const WINDOW_SIZE = 600;
const SNAPSHOT_COLORS = ['#e0a458', '#7ec4cf', '#c77dff'];
const LIVE_COLOR = '#4ade80';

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
}) {
  const { rows, dataKeyBase, snapshotCount } = props;
  const failureTicks = props.bankFailureMarkers
    ? rows.filter((r) => r.live_bankFailureMarker === 1).map((r) => r.tick)
    : [];

  return (
    <div className="chart-card">
      <h3>{props.title}</h3>
      <ResponsiveContainer width="100%" height={180}>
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
            <ReferenceLine key={t} x={t} stroke="#f87171" strokeOpacity={0.6} />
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
            <Scatter dataKey="live_bankruptcyDot_realGdp" fill="#fb923c" line={false} shape="circle" />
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
  const maxOffset = Math.max(0, props.metrics.length - WINDOW_SIZE);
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
      <MetricChart title="Real GDP" rows={rows} dataKeyBase="realGdp" snapshotCount={snapshotCount} bankruptcyDots bankFailureMarkers />
      <MetricChart title="Inflation %" rows={rows} dataKeyBase="inflation" snapshotCount={snapshotCount} referenceLine={2} />
      <MetricChart title="Unemployment %" rows={rows} dataKeyBase="unemployment" snapshotCount={snapshotCount} />
      <MetricChart title="Policy rate %" rows={rows} dataKeyBase="policyRate" snapshotCount={snapshotCount} />
      <MetricChart title="Total credit" rows={rows} dataKeyBase="totalCredit" snapshotCount={snapshotCount} />
      <MetricChart title="Gini (wealth)" rows={rows} dataKeyBase="giniWealth" snapshotCount={snapshotCount} />
    </div>
  );
}
