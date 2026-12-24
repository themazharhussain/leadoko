import { describe, expect, it } from 'vitest';
import { seedLoadByProvider } from './seed-load.js';

describe('seedLoadByProvider', () => {
  it("averages what each provider's seeds received per seed per day, and flags a pool over 40 a day", () => {
    const rows = seedLoadByProvider(
      [
        { id: 'g1', provider: 'google' },
        { id: 'g2', provider: 'google' },
        { id: 'm1', provider: 'microsoft' },
      ],
      new Map([
        ['g1', 7 * 30],
        ['g2', 7 * 20],
        ['m1', 7 * 41],
      ]),
      7
    );
    expect(rows).toEqual([
      { provider: 'google', seeds: 2, received: 350, averagePerSeedPerDay: 25, buyMore: false },
      { provider: 'microsoft', seeds: 1, received: 287, averagePerSeedPerDay: 41, buyMore: true },
      { provider: 'yahoo', seeds: 0, received: 0, averagePerSeedPerDay: 0, buyMore: false },
      { provider: 'other', seeds: 0, received: 0, averagePerSeedPerDay: 0, buyMore: false },
    ]);
  });

  it('is not flagged at exactly 40 a day', () => {
    const [google] = seedLoadByProvider([{ id: 'g', provider: 'google' }], new Map([['g', 280]]), 7);
    expect(google).toMatchObject({ averagePerSeedPerDay: 40, buyMore: false });
  });
});
