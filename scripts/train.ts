import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSim, tick } from '../src/sim/sim';
import { createNeuralBanker, NEURAL_NUM_WEIGHTS } from '../src/sim/bankers';
import { defaultParams } from '../src/sim/params';

// Evolution strategies training for the neural central banker, per PLAN.md:
// population 64 (32 antithetic pairs), sigma=0.05, lr=0.02, 200 generations x
// 8 seeds x 600 ticks. Measured at ~19s/generation with 8 seeds on this
// machine after the pre-Phase-3 perf pass (see docs/calibration-log.md) —
// ~65 minutes total, well within a practical single background run.
const POPULATION = 64; // 32 antithetic pairs
const SIGMA = 0.05;
const LR = 0.02;
const TICKS = 600;
const WARMUP_TICKS = 60;
const CHECKPOINT_EVERY = 20;

function argNumber(flag: string, fallback: number): number {
  const arg = process.argv.find((a) => a.startsWith(`--${flag}=`));
  return arg ? Number(arg.split('=')[1]) : fallback;
}

const GENERATIONS = argNumber('generations', 200);
const NUM_SEEDS = argNumber('seeds', 8);
const TRAIN_SEEDS = Array.from({ length: NUM_SEEDS }, (_, i) => 1000 + i);

function gaussian(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Fitness per PLAN.md: -sum[(inflation-2%)^2 + 0.5*(unemployment-5%)^2] over
// post-warmup ticks, minus 5x bank failures, minus bankruptcies/100 — averaged
// over the fixed training seeds.
function fitness(weights: number[]): number {
  let total = 0;
  for (const seed of TRAIN_SEEDS) {
    const banker = createNeuralBanker(weights, defaultParams);
    const state = createSim(defaultParams, seed, banker);
    let score = 0;
    let bankFailures = 0;
    let bankruptcies = 0;
    for (let i = 0; i < TICKS; i++) {
      const m = tick(state);
      if (i >= WARMUP_TICKS) {
        score -= (m.inflation - 0.02) ** 2 + 0.5 * (m.unemployment - 0.05) ** 2;
        bankFailures += m.bankFailuresThisTick;
        bankruptcies += m.bankruptciesThisTick;
      }
    }
    score -= 5 * bankFailures + bankruptcies / 100;
    total += score;
  }
  return total / TRAIN_SEEDS.length;
}

// Centered ranks in [-0.5, 0.5] — standard ES fitness shaping, robust to outliers/scale.
function rankTransform(values: number[]): number[] {
  const n = values.length;
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  const ranks = new Array<number>(n);
  order.forEach((originalIndex, rank) => {
    ranks[originalIndex] = rank / (n - 1) - 0.5;
  });
  return ranks;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function saveCheckpoint(weights: number[]): void {
  const outPath = path.join(__dirname, '..', 'public', 'policy-weights.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(weights));
  console.log(`  checkpoint saved to ${outPath}`);
}

function main(): void {
  let weights = Array.from({ length: NEURAL_NUM_WEIGHTS }, () => (Math.random() * 2 - 1) * 0.1);
  const numPairs = POPULATION / 2;

  console.log(
    `training neural banker: ${GENERATIONS} generations x ${POPULATION} pop x ${NUM_SEEDS} seeds x ${TICKS} ticks`,
  );
  const startTime = Date.now();

  for (let gen = 0; gen < GENERATIONS; gen++) {
    const epsilons: number[][] = [];
    const fitnesses: number[] = [];
    for (let p = 0; p < numPairs; p++) {
      const eps = Array.from({ length: NEURAL_NUM_WEIGHTS }, () => gaussian());
      const plus = weights.map((w, i) => w + SIGMA * eps[i]);
      const minus = weights.map((w, i) => w - SIGMA * eps[i]);
      epsilons.push(eps, eps.map((e) => -e));
      fitnesses.push(fitness(plus), fitness(minus));
    }

    const ranks = rankTransform(fitnesses);
    const grad = new Array<number>(NEURAL_NUM_WEIGHTS).fill(0);
    for (let i = 0; i < POPULATION; i++) {
      for (let j = 0; j < NEURAL_NUM_WEIGHTS; j++) grad[j] += ranks[i] * epsilons[i][j];
    }
    weights = weights.map((w, j) => w + (LR / (POPULATION * SIGMA)) * grad[j]);

    const best = Math.max(...fitnesses);
    const mean = fitnesses.reduce((a, b) => a + b, 0) / fitnesses.length;
    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(0);
    console.log(`gen ${gen + 1}/${GENERATIONS}  best=${best.toFixed(3)}  mean=${mean.toFixed(3)}  elapsed=${elapsedSec}s`);

    if ((gen + 1) % CHECKPOINT_EVERY === 0 || gen === GENERATIONS - 1) {
      saveCheckpoint(weights);
    }
  }
}

main();
