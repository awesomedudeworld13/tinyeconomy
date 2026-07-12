# Reality check: sim vs. US 1960–2024

How does tinyeconomy's emergent behavior compare to real US macro history? Data:
free FRED CSVs (`UNRATE`, `CPIAUCSL`, `GDPC1`), downloaded once and committed
under `docs/validation/data/` — no API key, no ongoing dependency. Sim side:
20 seeds x 600 ticks (Taylor banker), `npm run validate`.

This is a toy universe and it shows in the numbers below — some things line up,
some clearly don't. Both are reported honestly.

| Statistic | US 1960-2024 | tinyeconomy |
|---|---|---|
| Unemployment σ | 1.70pp | 6.49pp |
| Unemployment lag-1 autocorrelation | 0.967 | 0.768 |
| Inflation σ (YoY) | 2.81pp | 3.29pp |
| Avg. business-cycle length | 78 months | 9 months |
| Phillips correlation (inflation vs. unemployment) | 0.030 (positive) | -0.202 (negative) |

## Honest read

**Where it matches:** unemployment is persistent in both series — lag-1
autocorrelation is high for both (real: 0.97, sim:
0.77), meaning once a recession starts, both the
real economy and this toy one stay depressed for a while rather than bouncing
back next period. That's a real emergent property of the model (sticky
wages/prices, lagged production adjustment), not something hand-tuned to match
history — though real unemployment is still noticeably *more* persistent than
the sim's, consistent with the sim's shorter, choppier cycles below.

**Where it doesn't:** the sim's unemployment and inflation volatility (σ) run
several times higher than the real US economy's, and its business cycles
(9 months) are an order of magnitude shorter than the
real ones (78 months) — already flagged as a known
property in `docs/calibration-log.md`: this 200-household economy is dominated
by higher-frequency noise rather than the multi-year cycles real economies
show, because the labor market reacts within a single tick while price
discovery is comparatively slow, and sampling noise at N=200 amplifies swings
that would average out in a real economy of millions.

The Phillips correlation is the most interesting mismatch: real 1960-2024 data
shows essentially **no** aggregate relationship (0.030, near zero) —
consistent with the well-known instability of the long-run empirical Phillips
curve across many different monetary regimes. The sim instead shows a
moderate negative correlation (-0.202), i.e. the
textbook direction (higher unemployment, lower inflation) holds up *more*
cleanly in this toy economy than in 64 years of real, regime-shifting US data.
That's not a flaw to fix — it's a reminder that the sim runs one consistent
"regime" the whole time (same rules, same banker), while the real comparison
period spans wage-price controls, the 1970s oil shocks, Volcker disinflation,
and the post-2008/post-2020 low-rate era all mixed together.

## Reproducing

```
npm run validate
```

Downloads the three FRED series once (committed as CSV, so re-runs don't hit
the network), runs 20 seeds x 600 ticks, and regenerates this table.
