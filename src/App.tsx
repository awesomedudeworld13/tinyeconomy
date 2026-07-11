import { useEffect, useRef, useState } from 'react';
import { Sidebar } from './ui/Sidebar';
import { ChartGrid, type RunSnapshot } from './ui/ChartGrid';
import { AgentStrip } from './ui/AgentStrip';
import { defaultParams, type Params } from './sim/params';
import type { Metrics } from './sim/types';
import type { AgentSnapshot, SpeedMode, WorkerBankerKind, WorkerInMessage, WorkerOutMessage } from './worker/protocol';

const MAX_RETAINED_METRICS = 20000;
const MAX_SNAPSHOTS = 3;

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

  const [metrics, setMetrics] = useState<Metrics[]>([]);
  const [agentSnapshot, setAgentSnapshot] = useState<AgentSnapshot | null>(null);
  const [snapshots, setSnapshots] = useState<RunSnapshot[]>([]);

  useEffect(() => {
    let rafId = 0;
    const flush = () => {
      if (pendingMetricsRef.current.length > 0) {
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
      send(worker, { type: 'init', params: draft, seed, banker });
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

  return (
    <div className="app">
      <Sidebar
        seed={seed}
        onSeedChange={handleSeedChange}
        draft={draft}
        onDraftChange={handleDraftChange}
        banker={banker}
        onBankerChange={handleBankerChange}
        manualRate={manualRate}
        onManualRateChange={handleManualRateChange}
        speed={speed}
        onSpeedChange={handleSpeedChange}
        running={running}
        onRun={handleRun}
        onPause={handlePause}
        onReset={handleReset}
      />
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
        </div>
        <ChartGrid metrics={metrics} snapshots={snapshots} />
        <AgentStrip snapshot={agentSnapshot} />
      </main>
    </div>
  );
}

export default App;
