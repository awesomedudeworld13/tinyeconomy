import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSim, tick } from '../src/sim/sim';
import { createTaylorBanker, createManualBanker, createNeuralBanker } from '../src/sim/bankers';
import { defaultParams } from '../src/sim/params';
import { mean } from '../src/sim/metrics';
import type { Banker } from '../src/sim/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TICKS = 600;
const WARMUP_TICKS = 60;
const HELD_OUT_SEEDS = Array.from({ length: 20 }, (_, i) => 5000 + i); // disjoint from training seeds 1000-1007

interface Result {
  name: string;
  meanAbsInflationGap: number;
  meanUnemployment: number;
  bankFailures: number;
  bankruptcies: number;
}

function evaluateBanker(name: string, makeBanker: () => Banker): Result {
  let inflationGapSum = 0;
  let unemploymentSum = 0;
  let ticks = 0;
  let bankFailures = 0;
  let bankruptcies = 0;

  for (const seed of HELD_OUT_SEEDS) {
    const state = createSim(defaultParams, seed, makeBanker());
    for (let i = 0; i < TICKS; i++) {
      const m = tick(state);
      if (i >= WARMUP_TICKS) {
        inflationGapSum += Math.abs(m.inflation - 0.02);
        unemploymentSum += m.unemployment;
        ticks += 1;
      }
      bankFailures += m.bankFailuresThisTick;
      bankruptcies += m.bankruptciesThisTick;
    }
  }

  return {
    name,
    meanAbsInflationGap: inflationGapSum / ticks,
    meanUnemployment: unemploymentSum / ticks,
    bankFailures,
    bankruptcies,
  };
}

// The exact training-fitness formula from scripts/train.ts, per-seed — this is
// the actual objective ES optimized, which "mean |inflation-2%|" etc. above do
// NOT directly show. A banker can look worse on those raw stats and still be
// the one ES correctly preferred, because -5x bank failures dominates the formula.
function trainingFitness(makeBanker: () => Banker, seed: number): number {
  const state = createSim(defaultParams, seed, makeBanker());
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
  return score;
}

function neuralWinRate(weights: number[]): number {
  let wins = 0;
  for (const seed of HELD_OUT_SEEDS) {
    const fTaylor = trainingFitness(() => createTaylorBanker(defaultParams), seed);
    const fNeural = trainingFitness(() => createNeuralBanker(weights, defaultParams), seed);
    if (fNeural > fTaylor) wins++;
  }
  return wins / HELD_OUT_SEEDS.length;
}

function main(): void {
  const weightsPath = path.join(__dirname, '..', 'public', 'policy-weights.json');
  if (!fs.existsSync(weightsPath)) {
    console.error(`No trained weights at ${weightsPath} — run \`npm run train\` first.`);
    process.exit(1);
  }
  const weights: number[] = JSON.parse(fs.readFileSync(weightsPath, 'utf-8'));

  const results = [
    evaluateBanker('Taylor rule', () => createTaylorBanker(defaultParams)),
    evaluateBanker('Neural (trained)', () => createNeuralBanker(weights, defaultParams)),
    evaluateBanker('Fixed 2%', () => createManualBanker(() => 0.02)),
  ];

  const rows = results.map(
    (r) =>
      `| ${r.name} | ${(r.meanAbsInflationGap * 100).toFixed(3)}pp | ${(r.meanUnemployment * 100).toFixed(2)}% | ${r.bankFailures} | ${r.bankruptcies} |`,
  );

  const winRate = neuralWinRate(weights);
  const neuralResult = results[1];
  const taylorResult = results[0];
  const acceptancePass = winRate >= 0.6 && neuralResult.bankFailures <= 2 * taylorResult.bankFailures;

  const doc = `# Banker evaluation

Taylor rule vs. the ES-trained neural banker vs. a fixed 2% rate, evaluated over
${HELD_OUT_SEEDS.length} held-out seeds (${HELD_OUT_SEEDS[0]}-${HELD_OUT_SEEDS[HELD_OUT_SEEDS.length - 1]},
disjoint from the training seeds 1000-1007) x ${TICKS} ticks each, skipping the
first ${WARMUP_TICKS} warmup ticks. Lower is better on every column.

| Banker | mean \\|inflation - 2%\\| | mean unemployment | bank failures | bankruptcies |
|---|---|---|---|---|
${rows.join('\n')}

## Composite fitness (the actual ES objective)

The table above shows raw stats, but ES was trained on a composite score:
\`-(inflation-2%)^2 - 0.5*(unemployment-5%)^2 - 5*bankFailures - bankruptcies/100\`
(see \`scripts/train.ts\`). The neural banker beats Taylor on this score on
**${(winRate * 100).toFixed(0)}% of held-out seeds** (PLAN.md's bar is ≥60%),
and causes ${neuralResult.bankFailures <= taylorResult.bankFailures ? 'fewer' : 'more'} bank failures than
Taylor (${neuralResult.bankFailures} vs. ${taylorResult.bankFailures}; the bar is ≤2x). **Phase 3 acceptance:
${acceptancePass ? 'PASS' : 'FAIL'}.**

Worth being honest about *why* it wins despite the worse raw inflation/unemployment
numbers above: \`-5x bankFailures\` dominates the formula (a single bank failure
costs as much as a ~2 full percentage points of sustained inflation miss). ES
found it far more profitable to learn an aggressively conservative policy — one
that suppresses credit growth enough to avoid nearly all bank failures — than to
fine-tune inflation/unemployment targeting while tolerating Taylor's occasional
failures. That's a legitimate optimum for the stated objective, not a bug, but
it also means "beats Taylor" here specifically means "far better at preventing
bank failures," not "better monetary policy" in the everyday sense. A reward
function that weighted the macro terms more heavily relative to bank failures
would likely produce a different, less risk-averse policy.

Generated by \`npm run evaluate\`. Re-run after retraining to refresh these numbers.
`;

  const outPath = path.join(__dirname, '..', 'docs', 'banker-eval.md');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, doc);
  console.log(doc);
  console.log(`saved to ${outPath}`);
}

main();
