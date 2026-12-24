import { createHash } from 'node:crypto';

// Fixed dice for warm-up planning (docs/warmup-patterns.md). The same key always rolls the same numbers, so a plan
// worked out twice (a retry, a second engine) comes out identical, and needs nothing stored to stay the same.
// Keys name what they are for: `${mailboxId}:ramp`, `${mailboxId}:day:2026-11-02`.

/** A stream of numbers in [0, 1) that is always the same for the same key. */
export function diceFor(key: string): () => number {
  let state = createHash('sha256').update(key).digest().readUInt32BE(0);
  // mulberry32: small, fast and well spread; quality far beyond what scheduling needs.
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** One number in [low, high) from these dice. */
export function between(random: () => number, low: number, high: number): number {
  return low + random() * (high - low);
}

/** One whole number in [low, high] from these dice. */
export function wholeBetween(random: () => number, low: number, high: number): number {
  return Math.floor(between(random, low, high + 1));
}
