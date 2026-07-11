import { describe, it, expect } from 'vitest';
import { createSim, tick } from '../src/sim/sim';
import { createTaylorBanker } from '../src/sim/bankers';
import { defaultParams } from '../src/sim/params';

function run(seed: number, ticks: number) {
  const state = createSim(defaultParams, seed, createTaylorBanker(defaultParams));
  for (let i = 0; i < ticks; i++) tick(state);
  return state;
}

describe('sim determinism', () => {
  it('produces identical metrics at tick 300 for the same seed', () => {
    const a = run(7, 300);
    const b = run(7, 300);
    expect(a.history[299]).toEqual(b.history[299]);
  });
});

describe('sim conservation', () => {
  it('moneySupply changes only via the tracked flow ledger, each tick, for 100 ticks', () => {
    const state = createSim(defaultParams, 3, createTaylorBanker(defaultParams));
    let prevMoneySupply =
      state.households.reduce((s, h) => s + h.deposits, 0) + state.firms.reduce((s, f) => s + f.liquidity, 0);
    for (let i = 0; i < 100; i++) {
      const m = tick(state);
      const expectedDelta =
        m.govSpendingFlow -
        m.govRevenueFlow -
        m.haircutsFlow +
        m.loansIssuedFlow -
        m.principalRepaidFlow -
        m.loanInterestFlow +
        m.depositInterestFlow;
      const actualDelta = m.moneySupply - prevMoneySupply;
      expect(actualDelta).toBeCloseTo(expectedDelta, 6);
      prevMoneySupply = m.moneySupply;
    }
  });
});

describe('sim stability', () => {
  it('has no NaN or Infinity in any metric over 600 ticks x 5 seeds', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const state = run(seed, 600);
      for (const m of state.history) {
        for (const [key, value] of Object.entries(m)) {
          if (typeof value === 'number') {
            expect(Number.isFinite(value), `seed ${seed} tick ${m.tick} field ${key}`).toBe(true);
          } else if (Array.isArray(value)) {
            for (const v of value) {
              expect(Number.isFinite(v), `seed ${seed} tick ${m.tick} field ${key}`).toBe(true);
            }
          }
        }
      }
    }
  });
});
