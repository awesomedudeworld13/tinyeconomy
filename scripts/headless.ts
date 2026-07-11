import { createSim, tick } from '../src/sim/sim';
import { createTaylorBanker, createManualBanker } from '../src/sim/bankers';
import { defaultParams } from '../src/sim/params';
import { mean, stddev, countCycles } from '../src/sim/metrics';
import type { BankerKind } from '../src/sim/types';

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      out[key] = value;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const ticks = Number(args.ticks ?? 600);
const seed = Number(args.seed ?? 1);
const bankerKind = (args.banker ?? 'taylor') as BankerKind;
const manualRate = Number(args.rate ?? 0.03);

const banker =
  bankerKind === 'manual' ? createManualBanker(() => manualRate) : createTaylorBanker(defaultParams);

const state = createSim(defaultParams, seed, banker);

console.log(`tinyeconomy headless — seed=${seed} ticks=${ticks} banker=${bankerKind}`);
console.log(
  ['tick', 'realGdp', 'inflation%', 'unemp%', 'rate%', 'avgWage', 'credit', 'gini', 'bankrupt', 'failures'].join('\t'),
);

for (let i = 0; i < ticks; i++) {
  const m = tick(state);
  if (m.tick % 12 === 0) {
    console.log(
      [
        m.tick,
        m.realGdp.toFixed(1),
        (m.inflation * 100).toFixed(2),
        (m.unemployment * 100).toFixed(2),
        (m.policyRate * 100).toFixed(2),
        m.avgWage.toFixed(3),
        m.totalCredit.toFixed(1),
        m.giniWealth.toFixed(3),
        m.bankruptciesThisTick,
        m.bankFailuresThisTick,
      ].join('\t'),
    );
  }
}

const history = state.history;
const inflationSeries = history.map((m) => m.inflation);
const unemploymentSeries = history.map((m) => m.unemployment);
const totalBankruptcies = history.reduce((s, m) => s + m.bankruptciesThisTick, 0);
const totalFailures = history.reduce((s, m) => s + m.bankFailuresThisTick, 0);
const cycles = countCycles(unemploymentSeries, 0.02);

console.log('\n--- summary ---');
console.log(`inflation: mean=${(mean(inflationSeries) * 100).toFixed(2)}% sd=${(stddev(inflationSeries) * 100).toFixed(2)}%`);
console.log(`unemployment: mean=${(mean(unemploymentSeries) * 100).toFixed(2)}% sd=${(stddev(unemploymentSeries) * 100).toFixed(2)}%`);
console.log(`bankruptcies: ${totalBankruptcies}  bank failures: ${totalFailures}`);
console.log(`business cycles (unemployment local maxima, >2pp prominence): ${cycles}`);
