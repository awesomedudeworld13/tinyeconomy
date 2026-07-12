import { useEffect, useRef, useState } from 'react';
import { Sidebar } from './ui/Sidebar';
import { ChartGrid, type RunSnapshot, type ShockMarker } from './ui/ChartGrid';
import { AgentStrip } from './ui/AgentStrip';
import { CrisisLog } from './ui/CrisisLog';
import { AboutPage } from './ui/AboutPage';
import { KpiBar } from './ui/KpiBar';
import { defaultParams, type Params } from './sim/params';
import type { Metrics, Shock } from './sim/types';
import type { AgentSnapshot, SpeedMode, WorkerBankerKind, WorkerInMessage, WorkerOutMessage } from './worker/protocol';

const MAX_RETAINED_METRICS = 20000;
const MAX_SNAPSHOTS = 3;
const CHART_FLUSH_INTERVAL_MS = 200;
const DEFAULT_DURATION_TICKS = 120; // 10 simulated years

const SHOCK_PRESETS: { label: string; shock: Shock }[] = [
  { label: 'Recession', shock: { type: 'confidence', factor: 0.7, ticks: 12 } },
  { label: 'Oil shock', shock: { type: 'productivity', factor: 0.9 } },
  { label: 'Banking crisis', shock: { type: 'bankCapital', bankId: 0, loss: 0.5 } },
  { label: 'Wage spiral', shock: { type: 'wageShock', factor: 1.15 } },
];

const PAGES = [
  { id: 'overview', label: 'Overview' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'scenarios', label: 'Scenarios' },
  { id: 'about', label: 'About' },
] as const;
type PageId = (typeof PAGES)[number]['id'];

function App() {
  const workerRef = useRef<Worker | null>(null);
  const snapshotIdRef = useRef(0);

  // Worker messages arrive up to ~20/sec (more in bursts at max speed) — far more often
  // than React should re-render. Buffer them here and flush to state once per animation
  // frame instead of once per message, or high-speed runs overwhelm the scheduler and
  // drop state updates (e.g. Pause silently not taking visual effect).
  const pendingMetricsRef = useRef<Metrics[]>([]);
  const latestSnapshotRef = useRef<AgentSnapshot | null>(null);

  const [page, setPage] = useState<PageId>('overview');
  const [draft, setDraft] = useState<Params>(defaultParams);
  const [seed, setSeed] = useState(1);
  const [banker, setBanker] = useState<WorkerBankerKind>('taylor');
  const [manualRate, setManualRate] = useState(0.03);
  const [speed, setSpeed] = useState<SpeedMode>(10);
  const [duration, setDuration] = useState<number | undefined>(DEFAULT_DURATION_TICKS);
  const [running, setRunning] = useState(false);
  const [configDirty, setConfigDirty] = useState(true);
  const [neuralWeights, setNeuralWeights] = useState<number[] | null>(null);
  const [dueling, setDueling] = useState(false);

  const [metrics, setMetrics] = useState<Metrics[]>([]);
  const [agentSnapshot, setAgentSnapshot] = useState<AgentSnapshot | null>(null);
  const [snapshots, setSnapshots] = useState<RunSnapshot[]>([]);
  const [shockMarkers, setShockMarkers] = useState<ShockMarker[]>([]);

  useEffect(() => {
    let rafId = 0;
    let lastChartFlush = 0;
    const flush = (now: number) => {
      // The agent-strip canvas is cheap to redraw, so it can track every frame.
      // The chart grid re-renders several recharts SVGs over up to 600 points each —
      // that's the actual cost, so it's throttled far below 60fps; a data dashboard
      // doesn't need to visibly update faster than a few times a second.
      if (now - lastChartFlush >= CHART_FLUSH_INTERVAL_MS && pendingMetricsRef.current.length > 0) {
        lastChartFlush = now;
        const rows = pendingMetricsRef.current;
        pendingMetricsRef.current = [];
        setMetrics((prev) => {
          const next = prev.concat(rows);
          return next.length > MAX_RETAINED_METRICS ? next.slice(next.length - MAX_RETAINED_METRICS) : next;
        });
      }
      if (latestSnapshotRef.current) {
        setAgentSnapshot(latestSnapshotRef.current);
      }
      rafId = requestAnimationFrame(flush);
    };
    rafId = requestAnimationFrame(flush);

    const worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (e: MessageEvent<WorkerOutMessage>) => {
      const msg = e.data;
      if (msg.type === 'metrics') {
        pendingMetricsRef.current.push(...msg.rows);
      } else if (msg.type === 'agentSnapshot') {
        latestSnapshotRef.current = msg.snapshot;
      } else if (msg.type === 'shockApplied') {
        setShockMarkers((prev) => prev.concat({ tick: msg.tick, label: msg.label }));
      } else if (msg.type === 'runComplete') {
        setRunning(false);
        setConfigDirty(true);
      }
    };
    send(worker, { type: 'init', params: defaultParams, seed: 1, banker: 'taylor', durationTicks: DEFAULT_DURATION_TICKS });
    setConfigDirty(false);

    fetch(`${import.meta.env.BASE_URL}policy-weights.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('not found'))))
      .then((w: number[]) => setNeuralWeights(w))
      .catch(() => setNeuralWeights(null));

    return () => {
      cancelAnimationFrame(rafId);
      worker.terminate();
    };
  }, []);

  function send(worker: Worker, msg: WorkerInMessage) {
    worker.postMessage(msg);
  }

  function handleRun() {
    const worker = workerRef.current;
    if (!worker) return;
    if (configDirty) {
      send(worker, { type: 'init', params: draft, seed, banker, neuralWeights: neuralWeights ?? undefined, durationTicks: duration });
      pendingMetricsRef.current = [];
      latestSnapshotRef.current = null;
      setMetrics([]);
      setShockMarkers([]);
      setConfigDirty(false);
    }
    send(worker, { type: 'resume' });
    setRunning(true);
  }

  function handlePause() {
    if (!workerRef.current) return;
    send(workerRef.current, { type: 'pause' });
    setRunning(false);
  }

  function handleReset() {
    if (!workerRef.current) return;
    send(workerRef.current, { type: 'reset' });
    pendingMetricsRef.current = [];
    latestSnapshotRef.current = null;
    setMetrics([]);
    setShockMarkers([]);
    setRunning(false);
  }

  function handleInjectShock(preset: { label: string; shock: Shock }) {
    if (!workerRef.current) return;
    send(workerRef.current, { type: 'injectShock', shock: preset.shock, label: preset.label });
  }

  function handleDraftChange(patch: Partial<Params>) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setConfigDirty(true);
  }

  function handleSeedChange(next: number) {
    setSeed(next);
    setConfigDirty(true);
  }

  function handleBankerChange(next: WorkerBankerKind) {
    setBanker(next);
    setConfigDirty(true);
  }

  function handleDurationChange(next: number | undefined) {
    setDuration(next);
    setConfigDirty(true);
  }

  function handleManualRateChange(rate: number) {
    setManualRate(rate);
    if (workerRef.current) send(workerRef.current, { type: 'setManualRate', rate });
  }

  function handleSpeedChange(next: SpeedMode) {
    setSpeed(next);
    if (workerRef.current) send(workerRef.current, { type: 'setSpeed', speed: next });
  }

  function handleSnapshotRun() {
    if (metrics.length === 0) return;
    const id = snapshotIdRef.current++;
    setSnapshots((prev) => {
      const next = prev.concat({ id, metrics: metrics.slice() });
      return next.length > MAX_SNAPSHOTS ? next.slice(next.length - MAX_SNAPSHOTS) : next;
    });
  }

  function handleClearSnapshots() {
    setSnapshots([]);
  }

  function runToCompletion(worker: Worker, bankerKind: WorkerBankerKind, seedValue: number, ticksTarget: number): Promise<Metrics[]> {
    return new Promise((resolve) => {
      let collected: Metrics[] = [];
      const handler = (e: MessageEvent<WorkerOutMessage>) => {
        if (e.data.type !== 'metrics') return;
        collected = collected.concat(e.data.rows);
        if (collected.length >= ticksTarget) {
          worker.removeEventListener('message', handler);
          send(worker, { type: 'pause' });
          resolve(collected.slice(0, ticksTarget));
        }
      };
      worker.addEventListener('message', handler);
      send(worker, { type: 'setSpeed', speed: 'max' });
      send(worker, {
        type: 'init',
        params: draft,
        seed: seedValue,
        banker: bankerKind,
        neuralWeights: bankerKind === 'neural' ? (neuralWeights ?? undefined) : undefined,
      });
      send(worker, { type: 'resume' });
    });
  }

  async function handleBankerDuel() {
    const worker = workerRef.current;
    if (!worker || !neuralWeights || dueling) return;
    setDueling(true);
    setRunning(false);
    const taylorRun = await runToCompletion(worker, 'taylor', seed, 600);
    const neuralRun = await runToCompletion(worker, 'neural', seed, 600);
    pendingMetricsRef.current = [];
    latestSnapshotRef.current = null;
    setSnapshots((prev) =>
      prev
        .concat({ id: snapshotIdRef.current++, metrics: taylorRun }, { id: snapshotIdRef.current++, metrics: neuralRun })
        .slice(-MAX_SNAPSHOTS),
    );
    setMetrics(neuralRun);
    setConfigDirty(true);
    setDueling(false);
  }

  return (
    <div className="app">
      <Sidebar
        seed={seed}
        onSeedChange={handleSeedChange}
        draft={draft}
        onDraftChange={handleDraftChange}
        banker={banker}
        onBankerChange={handleBankerChange}
        neuralAvailable={neuralWeights !== null}
        manualRate={manualRate}
        onManualRateChange={handleManualRateChange}
        speed={speed}
        onSpeedChange={handleSpeedChange}
        duration={duration}
        onDurationChange={handleDurationChange}
        running={running}
        onRun={handleRun}
        onPause={handlePause}
        onReset={handleReset}
      />
      <main className="main">
        <KpiBar metrics={metrics} />
        <nav className="page-nav">
          {PAGES.map((p) => (
            <button
              key={p.id}
              className={`page-nav-tab ${page === p.id ? 'page-nav-tab-active' : ''}`}
              onClick={() => setPage(p.id)}
            >
              {p.label}
            </button>
          ))}
        </nav>

        {page === 'overview' && (
          <>
            <ChartGrid metrics={metrics} snapshots={[]} shockMarkers={shockMarkers} variant="compact" />
            <CrisisLog metrics={metrics} shockMarkers={shockMarkers} />
            <AgentStrip snapshot={agentSnapshot} />
          </>
        )}

        {page === 'analytics' && (
          <>
            <div className="toolbar">
              <button className="btn btn-small" onClick={handleSnapshotRun} disabled={metrics.length === 0}>
                Snapshot run
              </button>
              {snapshots.length > 0 && (
                <button className="btn btn-small" onClick={handleClearSnapshots}>
                  Clear snapshots ({snapshots.length})
                </button>
              )}
              <button className="btn btn-small" onClick={handleBankerDuel} disabled={!neuralWeights || dueling}>
                {dueling ? 'Dueling…' : 'Banker duel: Taylor vs Neural'}
              </button>
            </div>
            <ChartGrid metrics={metrics} snapshots={snapshots} shockMarkers={shockMarkers} variant="full" />
          </>
        )}

        {page === 'scenarios' && (
          <>
            <div className="toolbar">
              {SHOCK_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  className="btn btn-small btn-shock"
                  onClick={() => handleInjectShock(preset)}
                  disabled={dueling}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <CrisisLog metrics={metrics} shockMarkers={shockMarkers} />
            <ChartGrid metrics={metrics} snapshots={[]} shockMarkers={shockMarkers} variant="compact" />
          </>
        )}

        {page === 'about' && <AboutPage />}
      </main>
    </div>
  );
}

export default App;
