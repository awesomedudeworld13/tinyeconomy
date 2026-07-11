/// <reference lib="webworker" />
import { createSim, tick } from '../sim/sim';
import { createTaylorBanker, createManualBanker, createNeuralBanker } from '../sim/bankers';
import type { Params } from '../sim/params';
import type { Metrics, SimState } from '../sim/types';
import type { AgentSnapshot, SpeedMode, WorkerBankerKind, WorkerInMessage, WorkerOutMessage } from './protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const FRAME_MS = 50;
const TICKS_PER_FRAME: Record<SpeedMode, number> = { 1: 1, 10: 10, 100: 100, max: 500 };

let state: SimState | null = null;
let running = false;
let speed: SpeedMode = 10;
let lastParams: Params | null = null;
let lastSeed = 1;
let lastBanker: WorkerBankerKind = 'taylor';
let lastNeuralWeights: number[] | undefined;
const manualRateBox = { value: 0.03 };

function post(msg: WorkerOutMessage): void {
  ctx.postMessage(msg);
}

function makeBanker(kind: WorkerBankerKind, params: Params, neuralWeights?: number[]) {
  if (kind === 'manual') return createManualBanker(() => manualRateBox.value);
  if (kind === 'neural' && neuralWeights) return createNeuralBanker(neuralWeights, params);
  return createTaylorBanker(params);
}

function snapshotOf(s: SimState): AgentSnapshot {
  const latest = s.history[s.history.length - 1];
  return {
    tick: s.tick,
    households: s.households.map((h) => ({ employed: h.employerId !== null, wage: h.wage, deposits: h.deposits })),
    firms: s.firms.map((f) => ({
      alive: f.alive,
      inventory: f.inventory,
      liquidity: f.liquidity,
      price: f.price,
      wageOffer: f.wageOffer,
      employees: f.employees.length,
    })),
    banks: s.banks.map((b, i) => ({
      capitalRatio: latest ? latest.bankCapitalRatios[i] : 1,
      reserves: b.reserves,
      loans: b.loans,
      failed: b.failedTicksRemaining > 0,
    })),
  };
}

function initSim(params: Params, seed: number, banker: WorkerBankerKind, neuralWeights?: number[]): void {
  lastParams = params;
  lastSeed = seed;
  lastBanker = banker;
  lastNeuralWeights = neuralWeights;
  running = false;
  state = createSim(params, seed, makeBanker(banker, params, neuralWeights));
  post({ type: 'agentSnapshot', snapshot: snapshotOf(state) });
}

setInterval(() => {
  if (!running || !state) return;
  const n = TICKS_PER_FRAME[speed];
  const rows: Metrics[] = [];
  for (let i = 0; i < n; i++) rows.push(tick(state));
  post({ type: 'metrics', rows });
  post({ type: 'agentSnapshot', snapshot: snapshotOf(state) });
}, FRAME_MS);

ctx.onmessage = (e: MessageEvent<WorkerInMessage>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init':
      initSim(msg.params, msg.seed, msg.banker, msg.neuralWeights);
      break;
    case 'setSpeed':
      speed = msg.speed;
      break;
    case 'pause':
      running = false;
      break;
    case 'resume':
      running = true;
      break;
    case 'setManualRate':
      manualRateBox.value = msg.rate;
      break;
    case 'reset':
      if (lastParams) initSim(lastParams, lastSeed, lastBanker, lastNeuralWeights);
      break;
  }
};
