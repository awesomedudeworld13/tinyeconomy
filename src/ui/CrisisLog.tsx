import { useMemo } from 'react';
import type { Metrics } from '../sim/types';
import type { ShockMarker } from './ChartGrid';

export interface CrisisLogProps {
  metrics: Metrics[];
  shockMarkers: ShockMarker[];
}

interface LogEvent {
  tick: number;
  text: string;
  kind: 'failure' | 'recession' | 'spiral' | 'shock' | 'record';
}

const RECESSION_MA_WINDOW = 6;
const RECESSION_MIN_RUN = 6;
const SPIRAL_INFLATION_THRESHOLD = 0.1;
const SPIRAL_MIN_RUN = 12;
const MAX_EVENTS = 40;
const RECORD_WARMUP_TICKS = 12;
// Minimum improvement to count as a new record, not just noise re-breaking
// yesterday's record by a hair.
const GDP_RECORD_MIN_STEP = 1.02; // 2% higher
const RATE_RECORD_MIN_STEP = 0.01; // 1 percentage point

function trailingMean(values: number[], index: number, window: number): number {
  const start = Math.max(0, index - window + 1);
  let sum = 0;
  for (let i = start; i <= index; i++) sum += values[i];
  return sum / (index - start + 1);
}

function detectEvents(metrics: Metrics[], shockMarkers: ShockMarker[]): LogEvent[] {
  const events: LogEvent[] = [];

  for (const m of metrics) {
    if (m.bankFailuresThisTick > 0) {
      events.push({
        tick: m.tick,
        kind: 'failure',
        text: `Tick ${m.tick}: ${m.bankFailuresThisTick} bank failure${m.bankFailuresThisTick > 1 ? 's' : ''} — ${m.haircutsFlow.toFixed(0)} in deposits haircut`,
      });
    }
  }

  // Recession: 6+ consecutive ticks of a falling short-term real GDP moving average.
  const realGdp = metrics.map((m) => m.realGdp);
  const ma = realGdp.map((_, i) => trailingMean(realGdp, i, RECESSION_MA_WINDOW));
  let runStart = -1;
  for (let i = 1; i <= ma.length; i++) {
    const falling = i < ma.length && ma[i] < ma[i - 1];
    if (falling) {
      if (runStart === -1) runStart = i - 1;
    } else {
      if (runStart !== -1 && i - 1 - runStart >= RECESSION_MIN_RUN) {
        const slice = metrics.slice(runStart, i);
        const peakUnemployment = Math.max(...slice.map((m) => m.unemployment));
        events.push({
          tick: metrics[runStart].tick,
          kind: 'recession',
          text: `Tick ${metrics[runStart].tick}–${metrics[i - 1].tick}: recession, unemployment peaked ${(peakUnemployment * 100).toFixed(0)}%`,
        });
      }
      runStart = -1;
    }
  }

  // Inflation spiral: 12+ consecutive ticks above the threshold.
  runStart = -1;
  for (let i = 0; i <= metrics.length; i++) {
    const above = i < metrics.length && metrics[i].inflation > SPIRAL_INFLATION_THRESHOLD;
    if (above) {
      if (runStart === -1) runStart = i;
    } else {
      if (runStart !== -1 && i - runStart >= SPIRAL_MIN_RUN) {
        events.push({
          tick: metrics[runStart].tick,
          kind: 'spiral',
          text: `Tick ${metrics[runStart].tick}–${metrics[i - 1].tick}: inflation spiral, above ${(SPIRAL_INFLATION_THRESHOLD * 100).toFixed(0)}% for ${i - runStart} ticks`,
        });
      }
      runStart = -1;
    }
  }

  for (const s of shockMarkers) {
    events.push({ tick: s.tick, kind: 'shock', text: `Tick ${s.tick}: shock injected — ${s.label}` });
  }

  // All-time-high/low records, after a warmup period so the naturally-unstable
  // early ticks don't spam "new record" for every single tick.
  let maxGdp = -Infinity;
  let maxUnemployment = -Infinity;
  let minUnemployment = Infinity;
  let maxInflation = -Infinity;
  let minInflation = Infinity;
  for (let i = 0; i < metrics.length; i++) {
    const m = metrics[i];
    if (i < RECORD_WARMUP_TICKS) {
      maxGdp = Math.max(maxGdp, m.gdp);
      maxUnemployment = Math.max(maxUnemployment, m.unemployment);
      minUnemployment = Math.min(minUnemployment, m.unemployment);
      maxInflation = Math.max(maxInflation, m.inflation);
      minInflation = Math.min(minInflation, m.inflation);
      continue;
    }
    if (m.gdp > maxGdp * GDP_RECORD_MIN_STEP) {
      maxGdp = m.gdp;
      events.push({ tick: m.tick, kind: 'record', text: `Tick ${m.tick}: new GDP high — $${m.gdp.toFixed(0)}` });
    }
    if (m.unemployment > maxUnemployment + RATE_RECORD_MIN_STEP) {
      maxUnemployment = m.unemployment;
      events.push({
        tick: m.tick,
        kind: 'record',
        text: `Tick ${m.tick}: new unemployment high — ${(m.unemployment * 100).toFixed(1)}%`,
      });
    }
    if (m.unemployment < minUnemployment - RATE_RECORD_MIN_STEP) {
      minUnemployment = m.unemployment;
      events.push({
        tick: m.tick,
        kind: 'record',
        text: `Tick ${m.tick}: new unemployment low — ${(m.unemployment * 100).toFixed(1)}%`,
      });
    }
    if (m.inflation > maxInflation + RATE_RECORD_MIN_STEP) {
      maxInflation = m.inflation;
      events.push({
        tick: m.tick,
        kind: 'record',
        text: `Tick ${m.tick}: new inflation high — ${(m.inflation * 100).toFixed(2)}%`,
      });
    }
    if (m.inflation < minInflation - RATE_RECORD_MIN_STEP) {
      minInflation = m.inflation;
      events.push({
        tick: m.tick,
        kind: 'record',
        text: `Tick ${m.tick}: new inflation low — ${(m.inflation * 100).toFixed(2)}%`,
      });
    }
  }

  events.sort((a, b) => b.tick - a.tick);
  return events.slice(0, MAX_EVENTS);
}

export function CrisisLog(props: CrisisLogProps) {
  const events = useMemo(() => detectEvents(props.metrics, props.shockMarkers), [props.metrics, props.shockMarkers]);

  if (events.length === 0) {
    return null;
  }

  return (
    <div className="crisis-log">
      <h3>Situation log</h3>
      <ul>
        {events.map((e) => (
          <li key={`${e.kind}-${e.tick}-${e.text}`} className={`crisis-log-${e.kind}`}>
            {e.text}
          </li>
        ))}
      </ul>
    </div>
  );
}
