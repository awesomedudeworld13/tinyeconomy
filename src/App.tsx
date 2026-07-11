import { useEffect, useRef, useState } from 'react';
import { Sidebar } from './ui/Sidebar';
import { ChartGrid, type RunSnapshot } from './ui/ChartGrid';
import { AgentStrip } from './ui/AgentStrip';
import { HelpDialog } from './ui/HelpDialog';
import { defaultParams, type Params } from './sim/params';
import type { Metrics } from './sim/types';
import type { AgentSnapshot, SpeedMode, WorkerBankerKind, WorkerInMessage, WorkerOutMessage } from './worker/protocol';

const MAX_RETAINED_METRICS = 20000;
const MAX_SNAPSHOTS = 3;
const CHART_FLUSH_INTERVAL_MS = 200;

function App() {
  const workerRef = useRef<Worker | null>(null);
  const snapshotIdRef = useRef(0);

  // Worker messages arrive up to ~20/sec (more in bursts at max speed) — far more often
  // than React should re-render. Buffer them here and flush to state once per animation
  // frame instead of once per message, or high-speed runs overwhelm the scheduler and
  // drop state updates (e.g. Pause silently not taking visual effect).
  const pendingMetricsRef = useRef<Metrics[]>([]);
  const latestSnapshotRef = useRef<AgentSnapshot | null>(null);

  const [draft, setDraft] = useState<Params>(defaultParams);
  const [seed, setSeed] = useState(1);
  const [banker, setBanker] = useState<WorkerBankerKind>('taylor');
  const [manualRate, setManualRate] = useState(0.03);
  const [speed, setSpeed] = useState<SpeedMode>(10);
  const [running, setRunning] = useState(false);
  const [configDirty, setConfigDirty] = useState(true);
  const [neuralWeights, setNeuralWeights] = useState<number[] | null>(null);
  const [dueling, setDueling] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const [metrics, setMetrics] = useState<Metrics[]>([]);
  const [agentSnapshot, setAgentSnapshot] = useState<AgentSnapshot | null>(null);
  const [snapshots, setSnapshots] = useState<RunSnapshot[]>([]);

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
      }
    };
    send(worker, { type: 'init', params: defaultParams, seed: 1, banker: 'taylor' });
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
      send(worker, { type: 'init', params: draft, seed, banker, neuralWeights: neuralWeights ?? undefined });
      pendingMetricsRef.current = [];
      latestSnapshotRef.current = null;
      setMetrics([]);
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
    setRunning(false);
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
        running={running}
        onRun={handleRun}
        onPause={handlePause}
        onReset={handleReset}
        onOpenHelp={() => setHelpOpen(true)}
      />
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <main className="main">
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
        <ChartGrid metrics={metrics} snapshots={snapshots} />
        <AgentStrip snapshot={agentSnapshot} />
      </main>
    </div>
  );
}

export default App;
