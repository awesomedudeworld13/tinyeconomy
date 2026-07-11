// Deterministic seeded RNG (mulberry32). Same seed -> identical sequence.
export interface Rng {
  next(): number; // [0, 1)
  uniform(a: number, b: number): number;
  pick<T>(arr: readonly T[]): T;
  shuffle<T>(arr: T[]): T[]; // in-place, returns arr
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;

  function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function uniform(a0: number, b: number): number {
    return a0 + next() * (b - a0);
  }

  function pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(next() * arr.length)];
  }

  function shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  return { next, uniform, pick, shuffle };
}
