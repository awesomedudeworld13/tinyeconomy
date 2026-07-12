# tinyeconomy

> A tiny economy that lives in your browser tab. Built with Claude

![tinyeconomy dashboard](docs/screenshot.png)

An agent-based macro-economy simulation, defaulting with 200 households, 20 firms, 3 banks,
and a central bank, all running entirely client-side. Recessions, bank runs,
credit crunches, and rising inequality aren't scripted, they come from
simple per-agent rules interacting over time. Watch it, tune it, break it with
a shock, or hand the interest rate to a small neural network trained by
evolution instead of a human.

No external APIs, no backend, no API keys, no ongoing network dependency of
any kind. The simulator generates its own data, it runs in a Web Worker in
your browser and is hosted for free on GitHub Pages.

## Why

Most finance side-projects are dashboards over someone else's API. This one
owns the whole stack: the economy, the crisis, and the thing trying to fix it
are all code you can read. The interesting question isn't "what did the
market do today", it's "what rules produce a bank run at all."

## Grow a recession in 60 seconds

1. Open the live site (or `npm run dev`) and hit **Run** on the **Overview**
   page. The default seed starts near full employment.
2. Bump **Speed** to `100x` and watch the KPI bar at the top, time, GDP,
   average wage, and unemployment all update live.
3. Switch to the **Scenarios** tab and click **Recession**. That injects a
   temporary confidence shock into the running economy, watch unemployment
   climb on the chart and a violet marker appear at the injection tick.
4. Check the **Situation log** underneath: it auto-detects the recession
   (6+ ticks of falling real GDP), any bank failures it causes, and will flag
   an inflation spiral too if one develops — no need to eyeball six charts to
   know something happened.
5. Switch **Banker** in the sidebar from *Taylor rule* to *Neural* and hit
   **Reset** to replay the exact same seed under the trained policy instead.
   Or use **Banker duel** on the **Analytics** page to run both back-to-back
   and overlay the results.

## The model

One tick = one simulated month. Every tick, in order:

1. **Policy** (every 3rd tick) — the active banker (Taylor rule, manual, or
   neural) may adjust the policy rate.
2. **Firm planning** — each firm targets output based on recent demand,
   posts vacancies or lays off staff, and borrows from its bank if it needs
   cash (subject to the bank's capital requirement).
3. **Labor market** — unemployed households search for jobs; firms with
   unfilled vacancies raise wages, fully-staffed firms cut them.
4. **Production** — firms produce based on headcount and productivity.
5. **Income** — firms pay wages (taxed); the unemployed receive a benefit;
   deposits earn interest.
6. **Consumption** — households shop around for the cheapest of a few
   sampled firms and spend based on income, wealth, and the real interest rate.
7. **Pricing** — firms that sell out raise prices; overstocked firms cut them.
8. **Debt service & bankruptcy** — firms service loans; running out of cash
   means bankruptcy (employees fired, loan written off).
9. **Bank stress** — undercapitalized banks see deposit flight; insolvent
   banks fail outright (depositor haircut, loans written off, recapitalized
   by the government 12 ticks later).
10. **Metrics** — GDP, inflation, unemployment, credit, inequality (Gini), and
    more are recorded for that tick.

The full spec — every formula, every parameter default, and the four-phase
build plan this was actually built from — is in [`PLAN.md`](./PLAN.md).
Three real modeling bugs (not just tuning) turned up during calibration and
performance work, all documented honestly in
[`docs/calibration-log.md`](./docs/calibration-log.md) — including a wrong
assumption I made about wealth inequality only ever rising (it actually spikes
early then partly compresses from redistribution).

## The neural central banker

A small MLP (6 inputs → 16 hidden → 5 discrete rate-change actions) trained
with evolution strategies — no autograd, no ML library, hand-rolled matmul —
to minimize inflation/unemployment deviation and bank failures. Full results
in [`docs/banker-eval.md`](./docs/banker-eval.md); the short version:

| Banker | mean \|inflation − 2%\| | mean unemployment | bank failures | bankruptcies |
|---|---|---|---|---|
| Taylor rule | 1.743pp | 5.79% | 143 | 1560 |
| Neural (trained) | 2.309pp | 8.57% | **0** | 1639 |
| Fixed 2% | 2.164pp | 6.70% | 264 | 1592 |

The neural banker beats Taylor on the actual training objective on **100% of
20 held-out seeds**, mainly by learning an aggressively conservative policy
that avoids nearly all bank failures — at the cost of higher unemployment.
That's a legitimate optimum for the stated reward function, not a bug, and
the eval doc explains why in more detail.

## How real is it?

[`docs/validation/README.md`](./docs/validation/README.md) compares the sim's
emergent statistics (20 seeds, Taylor banker) against free FRED data for the
US economy, 1960–2024. Both series show highly persistent unemployment
(recessions don't bounce back next month) — a real emergent property, not
hand-tuned. Where it clearly diverges: the sim's volatility runs several times
higher than the real economy's, and its business cycles are roughly 9x
shorter, both consistent with a known property flagged during calibration —
this 200-household economy is dominated by higher-frequency noise rather than
the slow multi-year cycles a real economy of millions naturally averages out.

## Development

```bash
npm install
npm run dev        # local dev server
npm test           # vitest — determinism, conservation, stability
npm run build      # production build
npm run headless   # run N ticks from the CLI, print a metrics table
npm run train      # retrain the neural banker (evolution strategies, ~85 min)
npm run evaluate   # re-run the Taylor vs. neural vs. fixed-rate comparison
npm run validate   # re-run the FRED reality check
```

## Roadmap

Not built (see [`PLAN.md`](./PLAN.md) for the phased spec this came from):

- Challenge scenarios with scoring ("contain this bank run", "land this
  disinflation").
- Learned firm/bank policies, not just the central banker.
- In-browser retraining (currently a Node script).
- WASM sim core, if a future feature needs more throughput than the current
  ~5800 ticks/sec.
- Multi-economy trade.
