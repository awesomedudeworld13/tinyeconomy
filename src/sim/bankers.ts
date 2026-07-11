import type { Banker, Observation } from './types';
import type { Params } from './params';

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function createTaylorBanker(params: Params): Banker {
  return (obs: Observation): number => {
    const raw =
      params.taylorNeutralRate +
      params.taylorInflationCoeff * (obs.inflationEMA - params.taylorInflationTarget) +
      params.taylorOutputGapCoeff * obs.outputGapEMA;
    const target = clamp(raw, params.taylorRateMin, params.taylorRateMax);
    const delta = clamp(target - obs.lastRate, -params.taylorMaxMoveTick, params.taylorMaxMoveTick);
    return clamp(obs.lastRate + delta, params.taylorRateMin, params.taylorRateMax);
  };
}

/** Returns whatever rate the caller currently holds (e.g. a UI slider value). */
export function createManualBanker(getRate: () => number): Banker {
  return () => getRate();
}

// MLP 6 -> 16 -> 5, tanh hidden layer, argmax output over a fixed rate-delta menu.
// Trained offline by scripts/train.ts (evolution strategies); weights are a flat
// number[] of length INPUT*HIDDEN + HIDDEN + HIDDEN*OUTPUT + OUTPUT = 197, laid out
// as [W1, b1, W2, b2] with W1 row-major (input i, hidden j) -> W1[i*HIDDEN+j].
export const NEURAL_INPUT = 6;
export const NEURAL_HIDDEN = 16;
export const NEURAL_OUTPUT = 5;
export const NEURAL_NUM_WEIGHTS = NEURAL_INPUT * NEURAL_HIDDEN + NEURAL_HIDDEN + NEURAL_HIDDEN * NEURAL_OUTPUT + NEURAL_OUTPUT;
export const NEURAL_RATE_DELTAS = [-0.005, -0.0025, 0, 0.0025, 0.005];

function observationToInputs(obs: Observation): number[] {
  return [obs.inflationEMA, obs.unemployment, obs.outputGapEMA, obs.creditGrowth, obs.lastRate, obs.minBankCapitalRatio];
}

/** Pure forward pass — also used directly by scripts/train.ts and scripts/evaluate.ts. */
export function neuralForward(weights: number[], inputs: number[]): number[] {
  let o = 0;
  const w1 = weights.slice(o, (o += NEURAL_INPUT * NEURAL_HIDDEN));
  const b1 = weights.slice(o, (o += NEURAL_HIDDEN));
  const w2 = weights.slice(o, (o += NEURAL_HIDDEN * NEURAL_OUTPUT));
  const b2 = weights.slice(o, (o += NEURAL_OUTPUT));

  const hidden = new Array(NEURAL_HIDDEN);
  for (let j = 0; j < NEURAL_HIDDEN; j++) {
    let sum = b1[j];
    for (let i = 0; i < NEURAL_INPUT; i++) sum += inputs[i] * w1[i * NEURAL_HIDDEN + j];
    hidden[j] = Math.tanh(sum);
  }
  const output = new Array(NEURAL_OUTPUT);
  for (let k = 0; k < NEURAL_OUTPUT; k++) {
    let sum = b2[k];
    for (let j = 0; j < NEURAL_HIDDEN; j++) sum += hidden[j] * w2[j * NEURAL_OUTPUT + k];
    output[k] = sum;
  }
  return output;
}

export function createNeuralBanker(weights: number[], params: Params): Banker {
  return (obs: Observation): number => {
    const output = neuralForward(weights, observationToInputs(obs));
    let bestIdx = 0;
    for (let k = 1; k < NEURAL_OUTPUT; k++) if (output[k] > output[bestIdx]) bestIdx = k;
    return clamp(obs.lastRate + NEURAL_RATE_DELTAS[bestIdx], params.taylorRateMin, params.taylorRateMax);
  };
}
