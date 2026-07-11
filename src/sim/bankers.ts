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
