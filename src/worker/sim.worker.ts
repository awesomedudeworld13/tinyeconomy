/// <reference lib="webworker" />
import { createSim, tick } from '../sim/sim';
import { createTaylorBanker, createManualBanker, createNeuralBanker } from '../sim/bankers';
import type { Params } from '../sim/params';
import type { Metrics, Shock, SimState } from '../sim/types';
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
let durationTicks: number | undefined;
const manualRateBox = { value: 0.03 };
let pendingShocks: { shock: Shock; label: string }[] = [];

function post(msg: WorkerOutMessage): void {
  ctx.postMessage(msg);
}

function biggestBankId(s: SimState): number {
  return s.banks.reduce((best, b) => (b.loans > s.banks[best].loans ? b.id : best), 0);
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

function initSim(
  params: Params,
  seed: number,
  banker: WorkerBankerKind,
  neuralWeights?: number[],
  duration?: number,
): void {
  lastParams = params;
  lastSeed = seed;
  lastBanker = banker;
  lastNeuralWeights = neuralWeights;
  durationTicks = duration;
  running = false;
  pendingShocks = [];
  state = createSim(params, seed, makeBanker(banker, params, neuralWeights));
  post({ type: 'agentSnapshot', snapshot: snapshotOf(state) });
}

setInterval(() => {
  if (!running || !state) return;
  const n = TICKS_PER_FRAME[speed];
  const rows: Metrics[] = [];
  for (let i = 0; i < n; i++) {
    if (durationTicks !== undefined && state.tick >= durationTicks) {
      running = false;
      post({ type: 'runComplete' });
      break;
    }
    let shocksThisTick: Shock[] = [];
    if (pendingShocks.length > 0) {
      shocksThisTick = pendingShocks.map((p) => {
        if (p.shock.type === 'bankCapital') p.shock.bankId = biggestBankId(state!);
        return p.shock;
      });
      for (const p of pendingShocks) post({ type: 'shockApplied', tick: state.tick, label: p.label });
      pendingShocks = [];
    }
    rows.push(tick(state, shocksThisTick));
  }
  if (rows.length > 0) post({ type: 'metrics', rows });
  post({ type: 'agentSnapshot', snapshot: snapshotOf(state) });
}, FRAME_MS);

ctx.onmessage = (e: MessageEvent<WorkerInMessage>) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init':
      initSim(msg.params, msg.seed, msg.banker, msg.neuralWeights, msg.durationTicks);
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
      if (lastParams) initSim(lastParams, lastSeed, lastBanker, lastNeuralWeights, durationTicks);
      break;
    case 'injectShock':
      pendingShocks.push({ shock: msg.shock, label: msg.label });
      break;
  }
};
