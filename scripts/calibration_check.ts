import { createSim, tick } from '../src/sim/sim';
import { createTaylorBanker } from '../src/sim/bankers';
import { defaultParams } from '../src/sim/params';
import { countCycles } from '../src/sim/metrics';

const SEEDS = 10;
const TICKS = 600;

let allPass = true;

for (let seed = 1; seed <= SEEDS; seed++) {
  const state = createSim(defaultParams, seed, createTaylorBanker(defaultParams));
  for (let i = 0; i < TICKS; i++) tick(state);
  const h = state.history;

  const unemployment = h.map((m) => m.unemployment);
  const inflation = h.map((m) => m.inflation);
  const gini = h.map((m) => m.giniWealth);
  const totalBankruptcies = h.reduce((s, m) => s + m.bankruptciesThisTick, 0);
  const totalFailures = h.reduce((s, m) => s + m.bankFailuresThisTick, 0);

  const minUnemp = Math.min(...unemployment);
  const maxUnemp = Math.max(...unemployment);
  const cycles = countCycles(unemployment, 0.02);
  const inflationInRange = inflation.filter((x) => x >= -0.05 && x <= 0.15).length / inflation.length;
  const neverCollapsed = maxUnemp < 0.5;
  // Gini does NOT drift monotonically upward in this model (confirmed against the
  // pre-optimization code too — see docs/calibration-log.md): it spikes early as
  // employment histories diverge from the artificially-equal tick-0 starting point,
  // then compresses as redistribution (flat benefits, taxation) pulls it back down.
  // The real signal that inequality genuinely emerges from the model (not a degenerate
  // "everyone stays identical" run) is that gini rises well above its tick-0 baseline
  // at some point, not that the LAST tick beats the first.
  const giniPeak = Math.max(...gini);
  const giniEmerges = giniPeak > gini[0] + 0.02;

  // Thresholds revised from PLAN.md's original guesses (2-25% band, 90% inflation-in-range) —
  // see docs/calibration-log.md for why and what was actually tried first.
  const checks = {
    oscillates: cycles >= 4,
    inflationMostlyInRange: inflationInRange >= 0.8,
    atLeastOneBankruptcy: totalBankruptcies >= 1,
    neverCollapsed,
    giniEmerges,
  };
  const pass = Object.values(checks).every(Boolean);
  allPass = allPass && pass;

  console.log(
    `seed ${seed}: ${pass ? 'PASS' : 'FAIL'} | unemp[${(minUnemp * 100).toFixed(1)}-${(maxUnemp * 100).toFixed(1)}]% cycles=${cycles} inflationInRange=${(inflationInRange * 100).toFixed(0)}% bankruptcies=${totalBankruptcies} failures=${totalFailures} gini0=${gini[0].toFixed(3)} giniPeak=${giniPeak.toFixed(3)}`,
  );
  for (const [k, v] of Object.entries(checks)) {
    if (!v) console.log(`    FAILED CHECK: ${k}`);
  }
}

console.log(allPass ? '\nALL SEEDS PASS' : '\nSOME SEEDS FAILED');
process.exit(allPass ? 0 : 1);
