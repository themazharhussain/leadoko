import { describe, expect, it } from 'vitest';
import {
  type PairInput,
  type Provider,
  pickConversation,
  pickSeeds,
  type SeedCandidate,
  seedInboundLimit,
} from './pairing.js';

const seed = (id: string, provider: Provider, over: Partial<SeedCandidate> = {}): SeedCandidate => ({
  id,
  provider,
  ageDays: 60,
  sentToday: 0,
  sentThisWeek: 0,
  receivedToday: 0,
  inboundLimit: 20,
  healthy: true,
  ...over,
});
const seeds = [
  ...Array.from({ length: 50 }, (_, i) => seed(`g${i}`, 'google')),
  ...Array.from({ length: 40 }, (_, i) => seed(`m${i}`, 'microsoft')),
  ...Array.from({ length: 10 }, (_, i) => seed(`o${i}`, 'imap')),
];
const input = (over: Partial<PairInput> = {}): PairInput => ({
  senderId: 'sender',
  dayKey: '2026-11-03',
  count: 20,
  seeds,
  ...over,
});

describe('pickSeeds', () => {
  it('picks the asked number of different seeds, and the same ones when asked again', () => {
    const picked = pickSeeds(input());
    expect(picked).toHaveLength(20);
    expect(new Set(picked).size).toBe(20);
    expect(pickSeeds(input())).toEqual(picked);
    expect(pickSeeds(input({ dayKey: '2026-11-04' }))).not.toEqual(picked);
  });

  it('never emails a seed twice in a day, or a third time in a week, and never itself', () => {
    const busy = [
      seed('today', 'google', { sentToday: 1 }),
      seed('week', 'google', { sentThisWeek: 2 }),
      seed('sender', 'google'),
      seed('ok', 'google'),
    ];
    expect(pickSeeds(input({ seeds: busy, count: 4 }))).toEqual(['ok']);
  });

  it('follows the provider mix: the default (Microsoft first), or the workspace’s own split', () => {
    const tally = (mix?: Partial<Record<'google' | 'microsoft' | 'imap', number>>) => {
      const counts = { google: 0, microsoft: 0, imap: 0 };
      for (let d = 1; d <= 28; d += 1) {
        for (const id of pickSeeds(input({ dayKey: `2026-11-${String(d).padStart(2, '0')}`, count: 10, mix }))) {
          counts[seeds.find((s) => s.id === id)?.provider ?? 'imap'] += 1;
        }
      }
      return counts;
    };
    const byDefault = tally();
    expect(byDefault.microsoft).toBeGreaterThan(byDefault.google);
    expect(byDefault.google).toBeGreaterThan(byDefault.imap);
    const googleHeavy = tally({ google: 0.7, microsoft: 0.2, imap: 0.1 });
    expect(googleHeavy.google).toBeGreaterThan(googleHeavy.microsoft);
    const onlyMicrosoft = pickSeeds(input({ mix: { google: 0, microsoft: 1, imap: 0 } }));
    expect(onlyMicrosoft.every((id) => id.startsWith('m'))).toBe(true);
  });

  it('prefers established seeds', () => {
    const mixed = [
      ...Array.from({ length: 30 }, (_, i) => seed(`old${i}`, 'google', { ageDays: 90 })),
      ...Array.from({ length: 30 }, (_, i) => seed(`new${i}`, 'google', { ageDays: 0 })),
    ];
    let old = 0;
    for (let d = 1; d <= 20; d += 1) {
      old += pickSeeds(input({ seeds: mixed, count: 10, dayKey: `2026-11-${String(d).padStart(2, '0')}` })).filter(
        (id) => id.startsWith('old')
      ).length;
    }
    expect(old).toBeGreaterThan(120);
  });

  it('returns fewer when there are not enough seeds', () => {
    expect(pickSeeds(input({ seeds: seeds.slice(0, 3) }))).toHaveLength(3);
    expect(pickSeeds(input({ seeds: [] }))).toEqual([]);
  });
});

describe('pickConversation', () => {
  const library = [
    { id: 'a', usedCount: 4 },
    { id: 'b', usedCount: 1 },
    { id: 'c', usedCount: 1 },
    { id: 'd', usedCount: 0 },
  ];

  const pick = (seenBySender: [string, number][] = [], seenBySeed: [string, number][] = [], today: string[] = []) =>
    pickConversation({
      candidates: library,
      seenBySender: new Map(seenBySender),
      seenBySeed: new Map(seenBySeed),
      pickedToday: new Set(today),
      key: 'k',
    });

  it('takes the least-used thread that neither mailbox saw in the window', () => {
    expect(pick()).toBe('d');
    expect(['b', 'c']).toContain(pick([['d', 5]]));
    // Seen by the seed counts too.
    expect(pick([['d', 5]], [['b', 9]])).toBe('c');
  });

  it('when everything was seen, uses the thread seen longest ago, but never one picked today', () => {
    const seen: [string, number][] = [
      ['a', 1],
      ['b', 7],
      ['c', 8],
      ['d', 9],
    ];
    expect(pick(seen)).toBe('a');
    expect(pick(seen, [], ['a'])).toBe('b');
    expect(pick([], [], ['a', 'b', 'c', 'd'])).toBeNull();
  });
});

describe('seedInboundLimit and the inbound cap', () => {
  it('lets a seed receive twice what it sends a day, between 10 and 60', () => {
    expect(seedInboundLimit(0)).toBe(10);
    expect(seedInboundLimit(12)).toBe(24);
    expect(seedInboundLimit(100)).toBe(60);
  });

  it('never picks a seed whose own mail lands in spam too often', () => {
    const mixed = seeds.map((s, i) => (i % 3 ? s : { ...s, healthy: false }));
    const picked = pickSeeds(input({ seeds: mixed, count: 60 }));
    for (const id of picked) expect(mixed.find((s) => s.id === id)?.healthy).toBe(true);
  });

  it('never picks a seed that already received its share today', () => {
    const full = seeds.map((s, i) => (i % 2 ? { ...s, receivedToday: s.inboundLimit } : s));
    const picked = pickSeeds(input({ seeds: full, count: 50 }));
    for (const id of picked) expect(full.find((s) => s.id === id)?.receivedToday).toBe(0);
  });
});
