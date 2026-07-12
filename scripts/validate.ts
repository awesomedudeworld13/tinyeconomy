import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSim, tick } from '../src/sim/sim';
import { createTaylorBanker } from '../src/sim/bankers';
import { defaultParams } from '../src/sim/params';
import { mean, stddev, countCycles } from '../src/sim/metrics';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'docs', 'validation', 'data');
const FRED_SERIES = ['UNRATE', 'CPIAUCSL', 'GDPC1'] as const;
const RANGE_START = '1960-01-01';
const RANGE_END = '2024-12-31';

const SIM_SEEDS = 20;
const SIM_TICKS = 600;

async function downloadFredCsvs(): Promise<void> {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const series of FRED_SERIES) {
    const outPath = path.join(DATA_DIR, `${series}.csv`);
    if (fs.existsSync(outPath)) continue;
    const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${series}`;
    console.log(`downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`failed to download ${series}: ${res.status}`);
    fs.writeFileSync(outPath, await res.text());
  }
}

interface Observation {
  date: string;
  value: number;
}

function parseFredCsv(name: string): Observation[] {
  const raw = fs.readFileSync(path.join(DATA_DIR, `${name}.csv`), 'utf-8');
  const lines = raw.trim().split('\n').slice(1); // drop header
  return lines
    .map((line) => {
      const [date, value] = line.split(',');
      return { date, value: Number(value) };
    })
    .filter((o) => Number.isFinite(o.value) && o.date >= RANGE_START && o.date <= RANGE_END);
}

function lag1Autocorrelation(values: number[]): number {
  const m = mean(values);
  let num = 0;
  let den = 0;
  for (let i = 0; i < values.length; i++) den += (values[i] - m) ** 2;
  for (let i = 1; i < values.length; i++) num += (values[i] - m) * (values[i - 1] - m);
  return den > 0 ? num / den : 0;
}

function pearsonCorrelation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  const denom = Math.sqrt(da * db);
  return denom > 0 ? num / denom : 0;
}

/** 12-month % change, matching the sim's own inflation metric definition. */
function yoyChange(values: number[]): number[] {
  const out: number[] = [];
  for (let i = 12; i < values.length; i++) {
    out.push(values[i] / values[i - 12] - 1);
  }
  return out;
}

async function main(): Promise<void> {
  await downloadFredCsvs();

  const unrate = parseFredCsv('UNRATE');
  const cpi = parseFredCsv('CPIAUCSL');
  const gdp = parseFredCsv('GDPC1'); // quarterly

  const realUnemployment = unrate.map((o) => o.value / 100);
  const realInflation = yoyChange(cpi.map((o) => o.value));
  const realGdpQuarterly = gdp.map((o) => o.value);

  const realUnemploymentSigma = stddev(realUnemployment);
  const realUnemploymentAutocorr = lag1Autocorrelation(realUnemployment);
  const realInflationSigma = stddev(realInflation);
  // GDPC1 is quarterly; a "peak" is one quarter = 3 months, for comparison with
  // the sim's monthly ticks.
  const realCycleQuarters = countCycles(realGdpQuarterly, stddev(realGdpQuarterly) * 0.1);
  const realPhillipsCorr = pearsonCorrelation(
    realInflation.slice(0, Math.min(realInflation.length, realUnemployment.length)),
    realUnemployment.slice(0, Math.min(realInflation.length, realUnemployment.length)),
  );

  // --- Sim side: 20 seeds x 600 ticks, Taylor banker ---
  const simUnemployment: number[] = [];
  const simInflation: number[] = [];
  const simRealGdp: number[] = [];
  let simCyclesTotal = 0;

  for (let seed = 1; seed <= SIM_SEEDS; seed++) {
    const state = createSim(defaultParams, seed, createTaylorBanker(defaultParams));
    for (let i = 0; i < SIM_TICKS; i++) tick(state);
    const h = state.history;
    simUnemployment.push(...h.map((m) => m.unemployment));
    simInflation.push(...h.map((m) => m.inflation));
    simRealGdp.push(...h.map((m) => m.realGdp));
    simCyclesTotal += countCycles(
      h.map((m) => m.realGdp),
      0.02 * mean(h.map((m) => m.realGdp)),
    );
  }

  const simUnemploymentSigma = stddev(simUnemployment);
  const simUnemploymentAutocorr = lag1Autocorrelation(simUnemployment);
  const simInflationSigma = stddev(simInflation);
  const simPhillipsCorr = pearsonCorrelation(simInflation, simUnemployment);
  const simCyclesPerRun = simCyclesTotal / SIM_SEEDS;
  const simAvgCycleLengthTicks = SIM_TICKS / Math.max(1, simCyclesPerRun);

  const realAvgCycleLengthMonths = (realGdpQuarterly.length / Math.max(1, realCycleQuarters)) * 3;

  const doc = `# Reality check: sim vs. US 1960–2024

How does tinyeconomy's emergent behavior compare to real US macro history? Data:
free FRED CSVs (\`UNRATE\`, \`CPIAUCSL\`, \`GDPC1\`), downloaded once and committed
under \`docs/validation/data/\` — no API key, no ongoing dependency. Sim side:
${SIM_SEEDS} seeds x ${SIM_TICKS} ticks (Taylor banker), \`npm run validate\`.

This is a toy universe and it shows in the numbers below — some things line up,
some clearly don't. Both are reported honestly.

| Statistic | US 1960-2024 | tinyeconomy |
|---|---|---|
| Unemployment σ | ${(realUnemploymentSigma * 100).toFixed(2)}pp | ${(simUnemploymentSigma * 100).toFixed(2)}pp |
| Unemployment lag-1 autocorrelation | ${realUnemploymentAutocorr.toFixed(3)} | ${simUnemploymentAutocorr.toFixed(3)} |
| Inflation σ (YoY) | ${(realInflationSigma * 100).toFixed(2)}pp | ${(simInflationSigma * 100).toFixed(2)}pp |
| Avg. business-cycle length | ${realAvgCycleLengthMonths.toFixed(0)} months | ${simAvgCycleLengthTicks.toFixed(0)} months |
| Phillips correlation (inflation vs. unemployment) | ${realPhillipsCorr.toFixed(3)} (${realPhillipsCorr < 0 ? 'negative' : 'positive'}) | ${simPhillipsCorr.toFixed(3)} (${simPhillipsCorr < 0 ? 'negative' : 'positive'}) |

## Honest read

**Where it matches:** unemployment is persistent in both series — lag-1
autocorrelation is high for both (real: ${realUnemploymentAutocorr.toFixed(2)}, sim:
${simUnemploymentAutocorr.toFixed(2)}), meaning once a recession starts, both the
real economy and this toy one stay depressed for a while rather than bouncing
back next period. That's a real emergent property of the model (sticky
wages/prices, lagged production adjustment), not something hand-tuned to match
history — though real unemployment is still noticeably *more* persistent than
the sim's, consistent with the sim's shorter, choppier cycles below.

**Where it doesn't:** the sim's unemployment and inflation volatility (σ) run
several times higher than the real US economy's, and its business cycles
(${simAvgCycleLengthTicks.toFixed(0)} months) are an order of magnitude shorter than the
real ones (${realAvgCycleLengthMonths.toFixed(0)} months) — already flagged as a known
property in \`docs/calibration-log.md\`: this 200-household economy is dominated
by higher-frequency noise rather than the multi-year cycles real economies
show, because the labor market reacts within a single tick while price
discovery is comparatively slow, and sampling noise at N=200 amplifies swings
that would average out in a real economy of millions.

The Phillips correlation is the most interesting mismatch: real 1960-2024 data
shows essentially **no** aggregate relationship (${realPhillipsCorr.toFixed(3)}, near zero) —
consistent with the well-known instability of the long-run empirical Phillips
curve across many different monetary regimes. The sim instead shows a
${simPhillipsCorr < 0 ? 'moderate negative' : 'moderate positive'} correlation (${simPhillipsCorr.toFixed(3)}), i.e. the
textbook direction (higher unemployment, lower inflation) holds up *more*
cleanly in this toy economy than in 64 years of real, regime-shifting US data.
That's not a flaw to fix — it's a reminder that the sim runs one consistent
"regime" the whole time (same rules, same banker), while the real comparison
period spans wage-price controls, the 1970s oil shocks, Volcker disinflation,
and the post-2008/post-2020 low-rate era all mixed together.

## Reproducing

\`\`\`
npm run validate
\`\`\`

Downloads the three FRED series once (committed as CSV, so re-runs don't hit
the network), runs ${SIM_SEEDS} seeds x ${SIM_TICKS} ticks, and regenerates this table.
`;

  const outPath = path.join(__dirname, '..', 'docs', 'validation', 'README.md');
  fs.writeFileSync(outPath, doc);
  console.log(doc);
  console.log(`saved to ${outPath}`);
}

main();
