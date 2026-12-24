import { describe, expect, it } from 'vitest';
import { mailboxProfile } from './profile.js';
import { dailyTarget } from './ramp.js';
import { planSendTimes } from './schedule.js';
import { selfCheck } from './self-check.js';

const ids = Array.from({ length: 120 }, (_, i) => `mailbox-${i}`);
const day = { key: '2026-11-03', weekday: 2 };

describe('selfCheck', () => {
  it('finds nothing in a network planned by our own profile, ramp and scheduler', () => {
    const targets = ids.map((mailboxId) => ({
      mailboxId,
      target: dailyTarget({
        mailboxId,
        day,
        rampDays: 12,
        slowed: false,
        sendingCampaigns: false,
        seedsAvailable: 100,
      }),
    }));
    const planned = targets.flatMap(({ mailboxId, target }) =>
      planSendTimes({
        mailboxId,
        dayKey: day.key,
        timeZone: 'Europe/London',
        profile: mailboxProfile(mailboxId),
        count: target,
        notBefore: new Date('2026-11-03T00:00:00Z'),
        busy: [],
      }).map((at) => ({ mailboxId, at }))
    );
    expect(planned.length).toBeGreaterThan(1000);
    expect(selfCheck({ planned, targets, conversationUses: [] })).toEqual([]);
  });

  it('flags many emails in one five-minute slot', () => {
    const at = new Date('2026-11-03T09:02:00Z');
    const planned = ids.map((mailboxId) => ({ mailboxId, at }));
    expect(selfCheck({ planned, targets: [], conversationUses: [] })).toEqual([
      { kind: 'send_spike', slot: '2026-11-03T09:00:00.000Z', emails: 120 },
    ]);
  });

  it('flags many mailboxes on exactly the same target, the old "one staircase"', () => {
    const targets = ids.map((mailboxId) => ({ mailboxId, target: 13 }));
    expect(selfCheck({ planned: [], targets, conversationUses: [] })).toEqual([
      { kind: 'ramp_cluster', target: 13, mailboxes: 120 },
    ]);
  });

  it('flags a conversation used too often, and judges nothing on too little data', () => {
    expect(selfCheck({ planned: [], targets: [], conversationUses: [{ conversationId: 'c1', uses: 9 }] })).toEqual([
      { kind: 'conversation_reuse', conversationId: 'c1', uses: 9 },
    ]);
    const few = ids.slice(0, 5).map((mailboxId) => ({ mailboxId, target: 7 }));
    expect(selfCheck({ planned: [], targets: few, conversationUses: [] })).toEqual([]);
  });

  it('flags a network where everyone emails everyone, but not normal pairing', () => {
    const senders = Array.from({ length: 12 }, (_, i) => `s${i}`);
    const seeds = Array.from({ length: 12 }, (_, i) => `r${i}`);
    const everyone = senders.flatMap((from) => seeds.map((to) => ({ from, to })));
    expect(selfCheck({ planned: [], targets: [], conversationUses: [], pairs: everyone })).toEqual([
      { kind: 'network_density', density: 1, senders: 12, receivers: 12 },
    ]);
    const few = senders.flatMap((from, i) => [0, 1, 2].map((k) => ({ from, to: seeds[(i + k) % 12] ?? 'r0' })));
    expect(selfCheck({ planned: [], targets: [], conversationUses: [], pairs: few })).toEqual([]);
  });
});
