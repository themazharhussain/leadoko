import { describe, expect, it } from 'vitest';
import { type DayPlanInput, planDay } from './day-plan.js';
import type { SeedCandidate } from './pairing.js';
import { mailboxProfile } from './profile.js';

// Tuesday 03 Nov 2026, 06:00 in London: the planner runs before the working day.
const EARLY = new Date('2026-11-03T06:00:00Z');
const seeds: SeedCandidate[] = Array.from({ length: 60 }, (_, i) => ({
  id: `seed-${i}`,
  provider: i % 3 === 0 ? 'microsoft' : 'google',
  ageDays: 40,
  sentToday: 0,
  sentThisWeek: 0,
  receivedToday: 0,
  inboundLimit: 20,
  healthy: true,
}));
const conversations = Array.from({ length: 200 }, (_, i) => ({ id: `c${i}`, usedCount: i % 5 }));
function inputFor(mailboxId: string): DayPlanInput {
  return {
    mailboxId,
    now: EARLY,
    timeZone: 'Europe/London',
    rampDays: 10,
    health: { landings7d: { inbox: 95, tab: 0, spam: 5 } },
    sendingCampaigns: false,
    seeds,
    conversations,
    seenBySender: new Map(),
    seenBySeed: new Map(),
  };
}
/** A mailbox whose profile works on Tuesday 03 Nov 2026, so the tests are not about days off. */
const WORKING =
  Array.from({ length: 50 }, (_, i) => `client-${i}`).find((id) => planDay(inputFor(id)).status === 'planned') ??
  'client-0';
const base = (over: Partial<DayPlanInput> = {}): DayPlanInput => ({ ...inputFor(WORKING), ...over });

describe('planDay', () => {
  it('plans a day: its target in different seeds, unused conversations, times inside the profile', () => {
    const plan = planDay(base());
    expect(plan.status).toBe('planned');
    if (plan.status !== 'planned') return;
    expect(plan.sends).toHaveLength(plan.target);
    expect(new Set(plan.sends.map((s) => s.seedId)).size).toBe(plan.target);
    expect(new Set(plan.sends.map((s) => s.conversationId)).size).toBe(plan.target);
    const profile = mailboxProfile(base().mailboxId);
    for (const send of plan.sends) {
      const minute = send.at.getUTCHours() * 60 + send.at.getUTCMinutes();
      expect(minute).toBeGreaterThanOrEqual(profile.startMinute);
      expect(minute).toBeLessThan(profile.endMinute + 2 * 60);
    }
  });

  it('is the same plan when worked out twice, as a retry or a second engine would', () => {
    expect(planDay(base())).toEqual(planDay(base()));
  });

  it('skips a paused mailbox, a day off, and says why', () => {
    expect(
      planDay(base({ health: { landings7d: { inbox: 95, tab: 0, spam: 5 }, bounces30d: { sent: 200, bounced: 12 } } }))
    ).toMatchObject({ status: 'skipped', reason: 'paused' });
    expect(planDay(base({ now: new Date('2026-12-25T06:00:00Z') }))).toMatchObject({
      status: 'skipped',
      reason: 'day_off',
    });
  });

  it('skips when there is nobody to send to, or nothing left to say', () => {
    expect(planDay(base({ seeds: [] }))).toMatchObject({ status: 'skipped', reason: 'no_seeds' });
    expect(planDay(base({ conversations: [] }))).toMatchObject({ status: 'skipped', reason: 'no_conversations' });
    // Seeds that already received their day's share are not emailed.
    const full = seeds.map((s) => ({ ...s, receivedToday: s.inboundLimit }));
    expect(planDay(base({ seeds: full }))).toMatchObject({ status: 'skipped', reason: 'no_seeds' });
  });

  it('avoids threads the sender or the seed saw in the last 30 days, and halves and freezes a throttled mailbox', () => {
    const seenBySender = new Map(conversations.slice(0, 100).map((c) => [c.id, EARLY.getTime() - 86_400_000]));
    const seenBySeed = new Map(seeds.map((s) => [s.id, new Map(conversations.slice(100, 180).map((c) => [c.id, 1]))]));
    const plan = planDay(base({ seenBySender, seenBySeed }));
    if (plan.status !== 'planned') throw new Error('expected a plan');
    for (const send of plan.sends) expect(Number(send.conversationId.slice(1))).toBeGreaterThanOrEqual(180);
    const normal = planDay(base());
    const throttled = planDay(base({ health: { landings7d: { inbox: 70, tab: 0, spam: 30 } } }));
    expect(throttled).toMatchObject({ status: 'planned', rampGrows: false });
    if (normal.status !== 'planned' || throttled.status !== 'planned') throw new Error('expected plans');
    expect(throttled.target).toBeLessThan(normal.target);
    expect(throttled.brakes).toMatchObject({ state: 'slow', band: 'throttled', spacingFactor: 2 });
    // Watch keeps the volume: only cold sending and the seeds' behaviour change.
    const watched = planDay(base({ health: { landings7d: { inbox: 85, tab: 0, spam: 15 } } }));
    expect(watched).toMatchObject({ status: 'planned', target: normal.target, rampGrows: true });
  });
});
