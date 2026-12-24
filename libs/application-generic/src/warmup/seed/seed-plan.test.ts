import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import {
  SEED_ACTION_ATTEMPTS,
  SEED_DWELL_MAX_MS,
  SEED_DWELL_MIN_MS,
  SEED_ENGAGEMENT_GAP_MAX_MS,
  SEED_FILE_AFTER_RESCUE_MS,
  SEED_IMPORTANT_RATE,
  SEED_MORNING_SPREAD_MS,
  SEED_NEGLECT_RATE,
  SEED_PERSONA_BIAS,
  SEED_RATE_CEILING,
  SEED_READ_RATE,
  SEED_RECOVERY_IMPORTANT_RATE,
  SEED_RECOVERY_RESCUE_RATE,
  SEED_RESCUE_RATE,
  SEED_STAR_RATE,
} from '../shared/limits.js';
import { parseSeedActJob, seedActJobOptions } from './seed-act-job.js';
import { seedPersona } from './seed-persona.js';
import {
  awakeAt,
  dwellMs,
  localMinuteOfDay,
  planSeedActions,
  rolled,
  type SeedAction,
  type SeedPlanInput,
} from './seed-plan.js';

const MINUTE = 60_000;
// 10:00 in London (BST ends 25 Oct 2026, so London is UTC in November).
const MORNING = new Date('2026-11-02T10:00:00Z');
// A fixed id, so the mailbox's persona (and every statistical check below) is the same on every run.
const MAILBOX = '01940000-0000-7000-8000-000000000001';

/** Dice that roll these values in turn, then 0.5 for ever. */
const dice =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0.5;

/** Dice in the planner's order: rescue, neglect, read, important, star, wait; then morning spread and gaps. */
const rolls = (
  r: { rescue?: number; neglect?: number; read?: number; important?: number; star?: number; dwell?: number },
  ...rest: number[]
) => dice(r.rescue ?? 0, r.neglect ?? 0.99, r.read ?? 0, r.important ?? 0, r.star ?? 0, r.dwell ?? 0, ...rest);
const NEVER = 0.999;

const input = (overrides: Partial<SeedPlanInput> = {}): SeedPlanInput => ({
  placement: 'inbox',
  now: MORNING,
  mailboxId: MAILBOX,
  timeZone: 'Europe/London',
  recovery: false,
  random: rolls({}),
  ...overrides,
});

const actionsOf = (plan: ReturnType<typeof planSeedActions>) => plan.actions.map((planned) => planned.action);
const atOf = (plan: ReturnType<typeof planSeedActions>, action: SeedAction) =>
  plan.actions.find((planned) => planned.action === action)?.at;

/** A seeded random, so the rate tests are repeatable. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe('planSeedActions: what happens straight away', () => {
  it('rescues an email in spam now, then files it a moment later', () => {
    const plan = planSeedActions(input({ placement: 'spam' }));

    expect(actionsOf(plan).slice(0, 2)).toEqual(['rescue', 'file']);
    expect(atOf(plan, 'rescue')).toEqual(MORNING);
    expect(atOf(plan, 'file')).toEqual(new Date(MORNING.getTime() + SEED_FILE_AFTER_RESCUE_MS));
  });

  it('files every email straight away, and never rescues one that did not land in spam', () => {
    for (const placement of ['inbox', 'tab'] as const) {
      const plan = planSeedActions(input({ placement }));
      expect(actionsOf(plan)).not.toContain('rescue');
      expect(atOf(plan, 'file')).toEqual(MORNING);
    }
  });

  it('leaves a spam email unrescued when the rescue roll misses, but still files it', () => {
    const plan = planSeedActions(input({ placement: 'spam', random: rolls({ rescue: NEVER }) }));

    expect(actionsOf(plan)).not.toContain('rescue');
    expect(atOf(plan, 'file')).toEqual(MORNING);
  });

  it('rescues and files straight away even in the quiet night hours', () => {
    const night = new Date('2026-11-02T23:10:00Z');
    const plan = planSeedActions(input({ placement: 'spam', now: night }));

    expect(atOf(plan, 'rescue')).toEqual(night);
    expect(atOf(plan, 'file')).toEqual(new Date(night.getTime() + SEED_FILE_AFTER_RESCUE_MS));
  });
});

describe('planSeedActions: neglect', () => {
  it('a neglected email is still rescued and filed, but never read, marked important or starred', () => {
    const plan = planSeedActions(input({ placement: 'spam', random: rolls({ neglect: 0 }) }));

    expect(plan.neglected).toBe(true);
    expect(actionsOf(plan)).toEqual(['rescue', 'file']);
  });

  it('neglects about 7% of emails, nudged by the mailbox (0.6–1.4 times)', () => {
    const bias = seedPersona(MAILBOX).bias('neglect', SEED_PERSONA_BIAS.neglect);
    const edge = SEED_NEGLECT_RATE * bias;
    expect(planSeedActions(input({ random: rolls({ neglect: edge - 0.0001 }) })).neglected).toBe(true);
    expect(planSeedActions(input({ random: rolls({ neglect: edge + 0.0001 }) })).neglected).toBe(false);
  });
});

describe('planSeedActions: engagement after a wait', () => {
  it('reads, marks important and stars after the wait, in that order, a few seconds apart', () => {
    const plan = planSeedActions(input());

    expect(actionsOf(plan)).toEqual(['file', 'read', 'important', 'star']);
    const read = atOf(plan, 'read')?.getTime() ?? 0;
    const important = atOf(plan, 'important')?.getTime() ?? 0;
    const star = atOf(plan, 'star')?.getTime() ?? 0;
    expect(read - MORNING.getTime()).toBeGreaterThanOrEqual(SEED_DWELL_MIN_MS);
    expect(important).toBeGreaterThan(read);
    expect(important - read).toBeLessThan(SEED_ENGAGEMENT_GAP_MAX_MS);
    expect(star - important).toBeLessThan(SEED_ENGAGEMENT_GAP_MAX_MS);
  });

  it('rolls each action on its own chance', () => {
    const onlyImportant = planSeedActions(input({ random: rolls({ read: NEVER, important: 0, star: NEVER }) }));
    expect(actionsOf(onlyImportant)).toEqual(['file', 'important']);
    expect(atOf(onlyImportant, 'important')?.getTime()).toBe(MORNING.getTime() + dwellMs(0, seedPersona(MAILBOX)));

    const none = planSeedActions(input({ random: rolls({ read: NEVER, important: NEVER, star: NEVER }) }));
    expect(none.neglected).toBe(false);
    expect(actionsOf(none)).toEqual(['file']);
  });

  it('keeps the waking hours: an open that would fall after 22:30 waits for the next morning', () => {
    const plan = planSeedActions(
      input({ now: new Date('2026-11-02T22:25:00Z'), random: rolls({ important: NEVER, star: NEVER, dwell: 0.9 }, 0) })
    );

    expect(atOf(plan, 'file')?.toISOString()).toBe('2026-11-02T22:25:00.000Z');
    expect(atOf(plan, 'read')?.toISOString()).toBe('2026-11-03T07:30:00.000Z');
  });

  it('never opens, marks or stars in the quiet hours, whatever the dice', () => {
    const random = seeded(7);
    for (let i = 0; i < 300; i += 1) {
      const now = new Date(MORNING.getTime() + i * 17 * MINUTE);
      const plan = planSeedActions(input({ now, placement: 'spam', random }));
      for (const { action, at } of plan.actions) {
        if (action === 'rescue' || action === 'file') continue;
        const minute = localMinuteOfDay(at, 'Europe/London');
        expect(minute >= 7 * 60 + 30 && minute < 22 * 60 + 30).toBe(true);
      }
    }
  });
});

describe('planSeedActions: rates', () => {
  /** The share of emails to a pool of 500 mailboxes that get each action. */
  const shares = (overrides: Partial<SeedPlanInput> = {}, runs = 20_000) => {
    const random = seeded(42);
    const hits = new Map<SeedAction, number>();
    for (let i = 0; i < runs; i += 1) {
      const plan = planSeedActions(input({ placement: 'spam', mailboxId: `mailbox-${i % 500}`, random, ...overrides }));
      for (const action of actionsOf(plan)) hits.set(action, (hits.get(action) ?? 0) + 1);
    }
    return (action: SeedAction) => (hits.get(action) ?? 0) / runs;
  };
  const kept = 1 - SEED_NEGLECT_RATE;

  it('match the target rates across the pool: rescue 85%, read ~88% (95% of the 93% not neglected), important 30%, star 20%', () => {
    const share = shares();
    expect(share('rescue')).toBeCloseTo(SEED_RESCUE_RATE, 1);
    expect(share('read')).toBeCloseTo(SEED_READ_RATE * kept, 1);
    expect(share('important')).toBeCloseTo(SEED_IMPORTANT_RATE * kept, 1);
    expect(share('star')).toBeCloseTo(SEED_STAR_RATE * kept, 1);
    expect(share('file')).toBe(1);
  });

  it('help an inbox in recovery more: rescue 95%, important 60%', () => {
    const normal = shares();
    const recovery = shares({ recovery: true });
    expect(recovery('rescue')).toBeCloseTo(SEED_RECOVERY_RESCUE_RATE, 1);
    expect(recovery('important')).toBeCloseTo(SEED_RECOVERY_IMPORTANT_RATE * kept, 1);
    expect(recovery('rescue')).toBeGreaterThan(normal('rescue'));
    expect(recovery('star')).toBeCloseTo(normal('star'), 2);
  });

  it('a bias nudges a chance but never makes it certain; 0 and 1 stay exact', () => {
    expect(rolled(0.95, 1.2, () => SEED_RATE_CEILING - 0.001)).toBe(true);
    expect(rolled(0.95, 1.2, () => SEED_RATE_CEILING)).toBe(false);
    expect(rolled(0, 2, () => 0)).toBe(false);
    expect(rolled(1, 0.5, () => 0.999)).toBe(true);
    expect(rolled(0.3, 1.3, () => 0.38)).toBe(true);
    expect(rolled(0.3, 0.7, () => 0.22)).toBe(false);
  });
});

describe('seedPersona', () => {
  it('is fixed for a mailbox: the same id always gives the same biases', () => {
    for (const axis of Object.keys(SEED_PERSONA_BIAS) as (keyof typeof SEED_PERSONA_BIAS)[]) {
      const range = SEED_PERSONA_BIAS[axis];
      expect(seedPersona(MAILBOX).bias(axis, range)).toBe(seedPersona(MAILBOX).bias(axis, range));
    }
  });

  it('stays inside each range, differs between mailboxes, and between axes of one mailbox', () => {
    const values = new Set<number>();
    for (let i = 0; i < 200; i += 1) {
      for (const axis of Object.keys(SEED_PERSONA_BIAS) as (keyof typeof SEED_PERSONA_BIAS)[]) {
        const [low, high] = SEED_PERSONA_BIAS[axis];
        const bias = seedPersona(`mailbox-${i}`).bias(axis, SEED_PERSONA_BIAS[axis]);
        expect(bias).toBeGreaterThanOrEqual(low);
        expect(bias).toBeLessThanOrEqual(high);
        values.add(bias);
      }
    }
    expect(values.size).toBe(200 * Object.keys(SEED_PERSONA_BIAS).length);
  });

  it('makes the same email plan the same way for the same mailbox and dice', () => {
    const plan = () => planSeedActions(input({ placement: 'spam', random: seeded(3) }));
    expect(plan()).toEqual(plan());
  });
});

describe('dwellMs', () => {
  const persona = seedPersona(MAILBOX);

  it('stays between 45 seconds and an hour for any roll and any mailbox', () => {
    for (let i = 0; i < 100; i += 1) {
      const mailbox = seedPersona(`mailbox-${i}`);
      for (const roll of [0, 0.1, 0.5, 0.9, 0.999999]) {
        const wait = dwellMs(roll, mailbox);
        expect(wait).toBeGreaterThanOrEqual(SEED_DWELL_MIN_MS);
        expect(wait).toBeLessThanOrEqual(SEED_DWELL_MAX_MS);
      }
    }
  });

  it('is heavy-tailed: most opens within minutes, a few wait much longer', () => {
    const random = seeded(11);
    const waits = Array.from({ length: 10_000 }, () => dwellMs(random(), persona)).sort((a, b) => a - b);
    const median = waits[5_000] ?? 0;
    expect(median).toBeLessThan(15 * MINUTE);
    expect(waits[9_900]).toBeGreaterThan(40 * MINUTE);
    expect(waits.filter((wait) => wait < 10 * MINUTE).length / waits.length).toBeGreaterThan(0.4);
  });

  it('a slower mailbox waits longer for the same roll', () => {
    const slow = { bias: () => 1.3 };
    const quick = { bias: () => 0.7 };
    expect(dwellMs(0.6, slow)).toBeGreaterThan(dwellMs(0.6, quick));
  });
});

describe('awakeAt', () => {
  it('keeps a daytime moment as it is', () => {
    expect(awakeAt(MORNING, 'Europe/London', dice(0.5))).toEqual(MORNING);
  });

  it('uses the seed timezone: 06:00 in New York is still night there', () => {
    const at = awakeAt(new Date('2026-11-02T11:00:00Z'), 'America/New_York', dice(0));
    expect(at.toISOString()).toBe('2026-11-02T12:30:00.000Z');
  });

  it('spreads the morning over the first hour, never all at 07:30', () => {
    const at = awakeAt(new Date('2026-11-02T03:00:00Z'), 'Europe/London', dice(0.999));
    expect(at.getTime() - new Date('2026-11-02T07:30:00Z').getTime()).toBeLessThan(SEED_MORNING_SPREAD_MS);
    expect(at.getTime()).toBeGreaterThan(new Date('2026-11-02T08:29:00Z').getTime());
  });

  it('treats an unknown timezone as UTC rather than failing', () => {
    expect(localMinuteOfDay(new Date('2026-11-02T09:15:00Z'), 'Not/AZone')).toBe(9 * 60 + 15);
  });
});

describe('seed.act jobs', () => {
  const id = newId();

  it('has one job id per message and action, so planning twice queues nothing new', () => {
    const options = seedActJobOptions(id, 'read', 5 * MINUTE);
    expect(options).toMatchObject({ jobId: `seed-act-${id}-read`, delay: 5 * MINUTE, attempts: SEED_ACTION_ATTEMPTS });
    expect(seedActJobOptions(id, 'read', -MINUTE).delay).toBe(0);
  });

  it('drops a payload no release queued', () => {
    expect(parseSeedActJob({ workspaceId: id, inboundId: id, action: 'read', extra: 1 })).toEqual({
      workspaceId: id,
      inboundId: id,
      action: 'read',
    });
    expect(parseSeedActJob({ workspaceId: id, inboundId: id, action: 'delete' })).toBeNull();
    expect(parseSeedActJob({ workspaceId: id, inboundId: id, action: 'important' })?.action).toBe('important');
    expect(parseSeedActJob({ workspaceId: id, inboundId: id, action: 'star' })?.action).toBe('star');
    expect(parseSeedActJob({ workspaceId: 'x', inboundId: id, action: 'read' })).toBeNull();
  });
});
