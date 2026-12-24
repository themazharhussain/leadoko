import { createHash } from 'node:crypto';
import type { BiasRange } from '../shared/limits.js';

// A seed mailbox's fixed "personality" (warmup.md §4): how much more or less than the pool average it reads, marks
// important, stars, rescues, neglects, and how long it tends to wait. Derived from the mailbox id alone, so it never
// changes, needs nothing stored, and every engine computes the same one. Different axes are hashed separately, so a
// mailbox that stars a lot does not also have to read a lot.

export type SeedPersona = {
  /** A multiplier in [low, high] for this axis, the same every time for this mailbox. */
  bias(axis: string, range: BiasRange): number;
};

export function seedPersona(mailboxId: string): SeedPersona {
  return {
    bias(axis, [low, high]) {
      return low + unit(mailboxId, axis) * (high - low);
    },
  };
}

/** A number in [0, 1) from the mailbox id and the axis name. */
function unit(mailboxId: string, axis: string): number {
  const digest = createHash('sha256').update(`${mailboxId}:${axis}`).digest();
  // 48 bits is far more spread than a bias needs, and stays an exact integer in a double.
  return digest.readUIntBE(0, 6) / 2 ** 48;
}
