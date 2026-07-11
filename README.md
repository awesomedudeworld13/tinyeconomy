# tinyeconomy

> A tiny economy that lives in your browser tab.

![screenshot placeholder](docs/screenshot.png)

An agent-based macro-economy simulation — households, firms, banks, and a
central bank — running entirely client-side. Recessions, bank runs, credit
crunches, and rising inequality aren't scripted; they **emerge** from simple
per-agent rules. Watch it, tune it, break it, or hand the interest rate to a
neural network trained by evolution instead of a human.

No external APIs, no backend, no API keys. The simulator generates its own
data; it runs in a Web Worker in your browser and is hosted for free on
GitHub Pages.

## Why

Most finance side-projects are dashboards over someone else's API. This one
owns the whole stack: the economy, the crisis, and the thing trying to fix
it are all code you can read. The interesting question isn't "what did the
market do today" — it's "what rules produce a bank run at all."

## Status

Early build — sim core in progress. See [`PLAN.md`](./PLAN.md) for the full
phased spec (economic model, ML training approach, and roadmap).

## Development

```bash
npm install
npm run dev       # local dev server
npm test          # vitest
npm run build     # production build
```
