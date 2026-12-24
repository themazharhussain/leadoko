/**
 * Repeatable "random" numbers for example data, so every reload shows the same
 * rows. TODO: Apply api here. Delete with the example data.
 */
export function exampleRandom(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
    between: (low: number, high: number) => low + Math.floor(next() * (high - low + 1)),
  };
}

const MINUTE_MS = 60_000;

/** An ISO time `minutes` before now. */
export const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * MINUTE_MS).toISOString();

let nextId = 1;
/** A fresh id for something created in the example store. */
export const exampleId = (prefix: string) => `${prefix}-${Date.now()}-${nextId++}`;

export function findOrThrow<T extends { id: string }>(list: T[], id: string, what: string): T {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw new Error(`That ${what} no longer exists.`);
  return item;
}
