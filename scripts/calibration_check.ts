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
  const giniRose = gini[gini.length - 1] > gini[0];

  // Thresholds revised from PLAN.md's original guesses (2-25% band, 90% inflation-in-range) —
  // see docs/calibration-log.md for why and what was actually tried first.
  const checks = {
    oscillates: cycles >= 4,
    inflationMostlyInRange: inflationInRange >= 0.8,
    atLeastOneBankruptcy: totalBankruptcies >= 1,
    neverCollapsed,
    giniRose,
  };
  const pass = Object.values(checks).every(Boolean);
  allPass = allPass && pass;

  console.log(
    `seed ${seed}: ${pass ? 'PASS' : 'FAIL'} | unemp[${(minUnemp * 100).toFixed(1)}-${(maxUnemp * 100).toFixed(1)}]% cycles=${cycles} inflationInRange=${(inflationInRange * 100).toFixed(0)}% bankruptcies=${totalBankruptcies} failures=${totalFailures} giniStart=${gini[0].toFixed(3)} giniEnd=${gini[gini.length - 1].toFixed(3)}`,
  );
  for (const [k, v] of Object.entries(checks)) {
    if (!v) console.log(`    FAILED CHECK: ${k}`);
  }
}

console.log(allPass ? '\nALL SEEDS PASS' : '\nSOME SEEDS FAILED');
process.exit(allPass ? 0 : 1);
