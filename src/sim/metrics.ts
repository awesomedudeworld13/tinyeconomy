export function gini(values: number[]): number {
  const xs = values.map((v) => Math.max(0, v));
  const n = xs.length;
  if (n === 0) return 0;
  const sum = xs.reduce((a, b) => a + b, 0);
  if (sum === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  let cumulative = 0;
  for (let i = 0; i < n; i++) {
    cumulative += (i + 1) * sorted[i];
  }
  return (2 * cumulative) / (n * sum) - (n + 1) / n;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function stddev(values: number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
}

/** Counts local maxima at least `prominence` above both neighboring local minima. */
export function countCycles(series: number[], prominence: number): number {
  if (series.length < 3) return 0;
  let cycles = 0;
  let lastExtremeWasMin = true;
  let lastMin = series[0];
  for (let i = 1; i < series.length - 1; i++) {
    const isLocalMax = series[i] >= series[i - 1] && series[i] >= series[i + 1];
    const isLocalMin = series[i] <= series[i - 1] && series[i] <= series[i + 1];
    if (isLocalMax && lastExtremeWasMin && series[i] - lastMin > prominence) {
      cycles++;
      lastExtremeWasMin = false;
    } else if (isLocalMin) {
      lastMin = series[i];
      lastExtremeWasMin = true;
    }
  }
  return cycles;
}
