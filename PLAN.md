# tinyeconomy

> **A tiny economy that lives in your browser tab.**
> An agent-based macro-economy simulation — households, firms, banks, a central bank —
> where recessions, bank runs, and inflation spirals *emerge* from simple rules.
> Pure-sandbox lab bench UI. An evolution-trained neural central banker included.
> 100% free: no external APIs, no servers, hosted on GitHub Pages.

---

## How to use this document

This is the complete spec. It is written to be executed **phase by phase** by a
code-generation model (Sonnet/Haiku class). Rules for the executing model:

1. Do exactly what the phase says. Do not add features, abstractions, config
   systems, or dependencies not listed here.
2. Every numeric default in this doc goes in `src/sim/params.ts` — one flat
   exported object. Never hardcode a tunable number elsewhere.
3. Each phase ends with **Acceptance checks**. Run them. Do not proceed until
   they pass. If an emergent-behavior check fails, tune only the params flagged
   `[TUNE]` below, nothing else.
4. The sim package (`src/sim/**`) must stay **pure TypeScript with zero imports
   from outside `src/sim`** — no React, no DOM, no Node APIs. It runs identically
   in a Web Worker, in Node (training), and in tests.
5. All randomness goes through the seeded RNG. Same seed ⇒ bit-identical run.

---

## Stack (decided — do not revisit)

- **One package** (no monorepo): Vite + React + TypeScript.
- Tests: **vitest**. Charts: **recharts**. Agent grid: raw `<canvas>`.
- Training script runs with **tsx** (`npm run train`), imports the same sim code.
- Deploy: GitHub Actions → GitHub Pages (static).
- Dependencies allowed: `react`, `react-dom`, `recharts`, dev: `vite`,
  `typescript`, `vitest`, `tsx`, `@vitejs/plugin-react`. **Nothing else.**

## Repo layout

```
tinyeconomy/
  src/
    sim/                 # pure sim core — zero outside imports
      rng.ts             # mulberry32 seeded RNG
      params.ts          # ALL tunable defaults, one flat object
      types.ts           # Household, Firm, Bank, SimState, Metrics, Shock
      sim.ts             # createSim(params, seed) + tick(state) — the loop
      bankers.ts         # taylorBanker, neuralBanker(weights), manualBanker
      shocks.ts          # applyShock(state, shock)
      metrics.ts         # computeMetrics(state)
    worker/sim.worker.ts # runs sim, posts metric batches to UI
    ui/                  # React app (components listed in Phase 2)
    main.tsx
  scripts/
    train.ts             # evolution-strategies training (Node, tsx)
    headless.ts          # run N ticks, print metrics table (debug CLI)
  public/policy-weights.json   # trained neural banker weights
  docs/validation/       # Phase 4: FRED reality-check chapter
  test/                  # vitest suites
  .github/workflows/deploy.yml
```

---

## The economic model (the heart — implement exactly)

A simplified Lengnick/Mark-0 style ABM. One tick = one month. Policy decisions
every 3 ticks (quarterly).

### Agents & state

**Households (N=200)** `[TUNE: N]`
- `employerId: number | null`, `wage`, `deposits` (at one bank), `bankId`,
  `reservationWage`.

**Firms (N=20)**
- `price`, `wageOffer`, `inventory`, `liquidity` (deposits at a bank), `bankId`,
  `loan` (principal outstanding), `employees: number[]`, `demandMA`
  (exp. moving average of units sold), `vacancies`.

**Banks (N=3)**
- `reserves`, `deposits` (sum of client accounts — track via clients),
  `loans`, `capital = reserves + loans − deposits`.

**Central bank**: `policyRate` (annualized, e.g. 0.03). Set by the active banker
policy every 3 ticks.

**Government** (implicit, not an agent object): flat tax `τ = 0.05` on wages,
pays unemployment benefit `b = 0.5 × average wage` to each unemployed household.
Gov balance accumulates at the central bank; it may go negative (that's fine —
it's the money-creation valve).

### Initial values

- wages ≈ 1.0 (±10% uniform), prices ≈ 1.0 (±10%), household deposits = 2.0,
  firm liquidity = 10, firm inventory = 5, bank reserves such that initial
  capital ratio = 10%. Productivity `A = 3.0` (units per worker per tick).
  Unemployment starts at 10% (unassigned households).

### The tick loop — exact order

1. **Policy** (every 3rd tick): active banker sets `policyRate`
   (clamped 0–0.25). Banks derive `loanRate = policyRate + 0.02`,
   `depositRate = max(0, policyRate − 0.01)` (monthly rates = annual/12).

2. **Firm planning**: each firm targets `production = demandMA × 1.1`.
   Needed workers = ceil(target / A). If short → post vacancies; if over →
   fire the excess (random pick). Firms needing cash for the projected wage
   bill request a loan from their bank: bank grants it iff post-loan capital
   ratio `capital / loans ≥ 0.08` `[TUNE: capitalReq]` and firm's
   `loan / (demandMA × price × 12) < 2` (leverage cap). Loan adds to firm
   liquidity, bank loans, and firm's bank's deposits.

3. **Labor market**: shuffle unemployed households; each visits up to 5 random
   firms with vacancies, accepts if `wageOffer ≥ reservationWage`. On hire:
   wage = firm's wageOffer. Firms with unfilled vacancies raise
   `wageOffer ×= 1 + U(0, 0.05)`; firms with no vacancies and full staff cut
   `wageOffer ×= 1 − U(0, 0.02)`. Unemployed households decay
   `reservationWage ×= 0.99`; employed set it to their current wage.

4. **Production**: `output = A × employees.length`; adds to inventory.

5. **Income**: firms pay wages (from liquidity; if liquidity insufficient →
   immediate bankruptcy, see step 8). Households receive `wage × (1−τ)`.
   Unemployed receive benefit `b` from government. Deposit interest:
   households and firms earn `depositRate/12` on balances; paid by their bank
   (reduces bank capital).

6. **Consumption**: each household's budget
   `spend = 0.9 × monthlyIncome + 0.05 × deposits × (1 − 5×realRateSignal)`
   where `realRateSignal = clamp(policyRate − inflationEMA, −0.05, 0.05)`
   `[TUNE: the 0.9 / 0.05 / 5 coefficients]`. Household samples 3 random
   firms, buys from cheapest first up to budget/inventory, then next.
   Sales revenue → firm liquidity; unspent budget stays in deposits.
   Track units sold per firm → update `demandMA = 0.7×demandMA + 0.3×sold`.

7. **Pricing**: firm sold out (>95% of inventory) → `price ×= 1 + U(0, 0.04)`;
   inventory > 2× demandMA → `price ×= 1 − U(0, 0.03)`. Floor price at
   marginal cost `wageOffer / A`.

8. **Debt service & bankruptcy**: firms pay `loan × loanRate/12` interest +
   repay `loan × 0.05` principal. Firm with `liquidity < 0` → **bankrupt**:
   employees fired, remaining loan written off (bank capital −= loss),
   inventory destroyed. After 6 ticks a replacement firm spawns (median
   peers' price/wage, fresh liquidity 10 financed by government).

9. **Bank stress**: bank with `capital/loans < 0.04` is *distressed* — each of
   its depositor households moves deposits to the healthiest bank with
   probability 0.3 per tick (**this is the emergent bank-run mechanic**;
   deposit outflow reduces reserves 1:1). Bank with `capital ≤ 0` or
   `reserves < 0` → **fails**: loans written off, depositors haircut 20%
   (once), clients reassigned to surviving banks, bank recapitalized by
   government at 8% ratio after 12 ticks.

10. **Metrics** (append one row per tick):
    `gdp` (Σ units sold × price), `realGdp` (Σ units sold), `cpi`
    (sales-weighted avg price), `inflation` (12-tick % change of cpi, annualized),
    `inflationEMA` (0.9 decay), `unemployment`, `policyRate`, `avgWage`,
    `totalCredit`, `bankCapitalRatios[3]`, `giniWealth` (household deposits),
    `bankruptciesThisTick`, `moneySupply` (Σ all deposits).

### Shocks (shock injector — Phase 4, but define types now in `types.ts`)

`{ type: 'productivity', factor: 0.9 }` (A ×= factor),
`{ type: 'confidence', factor: 0.7, ticks: 12 }` (consumption coeff 0.9 ×= factor temporarily),
`{ type: 'bankCapital', bankId, loss: 0.5 }` (capital ×= 1−loss),
`{ type: 'wageShock', factor: 1.15 }` (all wages/wageOffers ×= factor).

### Banker policies (`bankers.ts`)

All three share the signature
`(obs: Observation) => number /* new annual policy rate */` where
`Observation = { inflationEMA, unemployment, outputGapEMA, creditGrowth, lastRate, minBankCapitalRatio }`
(outputGap = realGdp vs its own 5-year moving average, as a ratio − 1).

- **Taylor**: `rate = 0.02 + 1.5×(inflationEMA − 0.02) + 0.5×outputGap`, clamp 0–0.25,
  max move ±0.005 per decision.
- **Neural**: MLP 6→16→5, tanh hidden, argmax output over
  Δrate ∈ {−0.005, −0.0025, 0, +0.0025, +0.005}. Weights loaded from JSON
  (flat `number[]`, layer order W1,b1,W2,b2). Implement matmul by hand (~15
  lines) — **no ML library**.
- **Manual**: returns whatever the UI slider holds (worker receives it via message).

---

## Phase 0 — Scaffold (1 evening)

1. `npm create vite@latest tinyeconomy -- --template react-ts`; add vitest, tsx,
   recharts. Set `base: '/tinyeconomy/'` in `vite.config.ts`.
2. Create the repo layout above with stub files. `rng.ts`: mulberry32 returning
   `{ next(): number /* [0,1) */, pick, shuffle, uniform(a,b) }`.
3. `.github/workflows/deploy.yml`: on push to main → npm ci, test, build,
   deploy `dist/` to Pages (use `actions/deploy-pages`).
4. README stub: name, tagline, screenshot placeholder, "why" paragraph.

**Acceptance**: `npm test` passes (one trivial rng test: seed 42 first 3 values
are deterministic across two instantiations), `npm run build` succeeds, Pages
workflow green.

## Phase 1 — Sim core, headless (≈1 week of evenings)

1. Implement `types.ts`, `params.ts`, `sim.ts` (`createSim`, `tick`),
   `metrics.ts`, `bankers.ts` (Taylor + manual only), exactly per the model
   spec above.
2. `scripts/headless.ts`: `npm run headless -- --ticks 600 --seed 1 --banker taylor`
   → prints a metrics table every 12 ticks + summary (mean/σ of inflation &
   unemployment, # bankruptcies, # bank failures, cycle count).
3. Tests (`test/sim.test.ts`):
   - determinism: same seed twice ⇒ deep-equal metrics at tick 300.
   - conservation: `moneySupply` change per tick equals government net
     spending − haircuts (assert within 1e-6) for 100 ticks.
   - no NaN/Infinity in any metric over 600 ticks × 5 seeds.

**Acceptance (emergent sanity — the calibration gate).** Over 10 seeds × 600
ticks with the Taylor banker:
- unemployment **oscillates** (≥4 local maxima >2pp above neighboring minima
  ⇒ business cycles exist) and never exceeds **50%** (no permanent collapse),
- annualized inflation within −5%…+15% on ≥80% of ticks,
- at least one bankruptcy occurs,
- `giniWealth` peaks at least 0.02 above its tick-0 value (wealth inequality
  genuinely emerges from employment/income differences — gini does NOT drift
  monotonically upward in this model; it spikes early as income histories
  diverge from the artificially-equal tick-0 starting point, then compresses
  as flat unemployment benefits + taxation redistribute it back down).

(Revised from an earlier 2%–25% unemployment band, a 90% inflation-in-range
threshold, and a "final tick beats first tick" gini check — all were guesses
made before the model had ever been run, or before its actual (non-monotonic)
inequality dynamics were understood. See `docs/calibration-log.md` for the
three real bugs found first, the performance pass before Phase 3, and what
was tried before touching these numbers.)

If a check fails, tune only `[TUNE]` params, re-run, and log what changed in
`docs/calibration-log.md` (one line per attempt).

## Phase 2 — Lab-bench dashboard (≈1 week)

Single-page layout: **left sidebar (controls) + main chart grid + bottom agent
strip**. Dark, clinical "instrument" aesthetic. No routing.

1. `worker/sim.worker.ts`: owns the sim. Messages in:
   `{init: {params, seed, banker}}`, `{setSpeed}`, `{pause}`, `{resume}`,
   `{setManualRate}`, `{injectShock}` (Phase 4), `{reset}`. Messages out:
   batched metric rows (every 5 ticks at high speed) + a slim agent snapshot
   (employment flags, firm healths, bank ratios) every 10 ticks.
2. Sidebar controls: seed input, household/firm/bank counts, capital
   requirement, tax rate, benefit ratio, banker select (Taylor/Manual — Neural
   arrives Phase 3), manual-rate slider (visible when Manual), speed
   (1×/10×/100×/max), Run/Pause/Reset.
3. Chart grid (recharts `LineChart`, last 600 ticks, window slider):
   real GDP, inflation (with 2% reference line), unemployment, policy rate,
   total credit, Gini. Red vertical markers on bank failures, orange dots on
   bankruptcy spikes.
4. Agent strip (canvas): households as a 20×10 dot grid (green employed / grey
   unemployed), firms as bars (height = inventory, color = liquidity health),
   banks as 3 gauges (capital ratio; red < 4%). Hover = tooltip with agent
   internals.
5. Run compare: "Snapshot run" button stores current metrics array (in-memory,
   max 3) and overlays them as dashed lines on each chart.

**Acceptance**: 600 ticks at max speed completes < 5 s; UI stays responsive;
pausing/resuming/reseeding works; two snapshots overlay correctly; deployed
Pages site works.

## Phase 3 — The neural central banker (≈1 week)

1. `scripts/train.ts` — **evolution strategies** (no autograd, no deps):
   - Policy: the MLP in `bankers.ts` (6→16→5 = 197 params).
   - Fitness(θ): mean over 8 fixed seeds of
     `−Σ_ticks [ (inflation−0.02)² + 0.5×(unemployment−0.05)² ] − 5×bankFailures − 1×bankruptcies/100`
     over 600 ticks (skip first 60 warm-up ticks).
   - ES loop: population 64 (32 antithetic pairs), σ=0.05, lr=0.02,
     rank-normalized fitness, 200 generations. Print best/mean fitness per
     generation; checkpoint best θ to `public/policy-weights.json` every 20.
   - `npm run train` should finish in <2 h on a laptop. If a single 600-tick
     run exceeds 50 ms, profile and optimize inner loops (typed arrays, no
     per-tick allocation in hot paths) before training.
2. `scripts/evaluate.ts`: table over 20 held-out seeds — Taylor vs Neural vs
   fixed-2% rate: mean |inflation−2%|, mean unemployment, bank failures,
   bankruptcies. Save as `docs/banker-eval.md`.
3. UI: add **Neural** to banker select (fetch weights JSON). Add a "banker
   duel" preset button: runs same seed with Taylor then Neural (max speed) and
   shows both as overlaid snapshots.

**Acceptance**: neural banker beats Taylor on the fitness metric on ≥60% of 20
held-out seeds, and never causes >2× Taylor's bank failures. If not, extend to
400 generations or raise σ to 0.1 — do not touch the sim.

## Phase 4 — Shocks, polish, reality check (≈1 week)

1. Shock injector UI: four buttons (recession = confidence shock, oil shock =
   productivity, banking crisis = bankCapital on biggest bank, wage spiral) +
   markers on charts at injection ticks. Watch the banker fight back.
2. Crisis log panel: auto-generated event feed ("Tick 214: Bank 2 failed —
   3,400 in deposits haircut", "Tick 300–360: recession, unemployment peaked 18%").
   Detection rules: recession = 6+ ticks of falling realGdp MA; crisis = bank
   failure; spiral = inflation >10% for 12+ ticks.
3. **Reality check chapter** (`docs/validation/`): script
   `npm run validate` downloads (once, committed as CSV)
   `https://fred.stlouisfed.org/graph/fredgraph.csv?id=UNRATE`, `CPIAUCSL`,
   `GDPC1` — free, no API key. Compare sim (20 seeds, Taylor) vs US 1960–2024:
   unemployment σ and autocorrelation, inflation σ, business-cycle length
   distribution (peak-to-peak), Phillips scatter (Δinflation vs unemployment,
   report correlation sign). Write up honestly in `docs/validation/README.md`
   with charts (matplotlib not allowed — generate SVGs from the TS script or
   screenshot the dashboard; keep it simple: markdown tables are enough).
4. README: hero GIF, "grow a recession" 60-second tour, model description
   (paste the tick loop above), banker-eval table, validation summary, roadmap.

**Acceptance**: each shock produces a visibly sensible response; crisis log
fires correctly on a scripted scenario seed; validation doc states at least
one honest match and one honest mismatch with reality; Pages site is the
full lab.

---

## Roadmap after v1 (do not build now)

Challenge scenarios with scoring · learned firm/bank policies · in-browser
retraining · WASM sim core if perf demands · multi-economy trade.

## Usage-saving protocol for the executing model

Feed one phase at a time. Start each session with: this file + the current
phase number + `git log --oneline -5`. The model must not read other phases.
End each session by committing with message `phase-N: <what>` (no Claude
co-author tag).
