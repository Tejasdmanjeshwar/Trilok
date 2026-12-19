/** Fast, nonzero xorshift32 PRNG; no browser RNG or wall-clock access. */
export class SeededRandom {
  private state: number;
  constructor(seed: number) {
    if (!Number.isSafeInteger(seed)) throw new Error("AI seed must be a safe integer.");
    this.state = (seed | 0) || 0x6d2b79f5;
  }
  next(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x;
    return (x >>> 0) / 0x100000000;
  }
}
/** Spreads a seed's bits (small or nearby seeds give unrelated streams). */
export function mixSeed(seed: number): number {
  let h = Math.imul((seed | 0) ^ 0x5bd1e995, 0x9e3779b1);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13;
  return h | 0 || 0x6d2b79f5;
}
