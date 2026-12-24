import type { Domain, Mailbox } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import {
  blocklistedAlert,
  countAlerts,
  dnsFailingAlert,
  mailboxHealthAlert,
  reputationBlockAlert,
  sortAlerts,
} from './admin-alerts.js';

const workspaceId = newId();
const mailboxId = newId();

const inbox = (overrides: Partial<Mailbox>) =>
  ({
    id: mailboxId,
    workspaceId,
    address: 'jane@acme.example',
    kind: 'client',
    ...overrides,
  }) as Mailbox;

describe('mailboxHealthAlert', () => {
  it('is nothing for an inbox running normally', () => {
    expect(mailboxHealthAlert(inbox({ warmup: { health: 'normal' } as Mailbox['warmup'] }))).toBeNull();
    expect(mailboxHealthAlert(inbox({}))).toBeNull();
  });

  it('says why a paused inbox was paused, dated from the event', () => {
    const at = new Date('2026-11-01T02:00:00Z');
    const alert = mailboxHealthAlert(
      inbox({
        warmup: { health: 'paused' } as Mailbox['warmup'],
        health: { band: 'quarantined', reason: 'bounces_high', coldFactor: 0 },
      }),
      { type: 'paused', reason: 'bounces_high', at }
    );
    expect(alert).toEqual({
      kind: 'mailbox_paused',
      at,
      reason: 'Warm-up for this inbox is now paused for 7 days because too many of the emails it sent have bounced.',
      workspaceId: workspaceId,
      mailboxId: mailboxId,
      address: 'jane@acme.example',
    });
  });

  it('falls back to the check time and the stored reason when no event is known', () => {
    const checkedAt = new Date('2026-11-02T02:00:00Z');
    const alert = mailboxHealthAlert(
      inbox({
        warmup: { health: 'slow' } as Mailbox['warmup'],
        health: { band: 'throttled', reason: 'spam_landing', coldFactor: 0.5, checkedAt },
      })
    );
    expect(alert).toMatchObject({ kind: 'mailbox_slowed', at: checkedAt });
    expect(alert?.reason).toContain('slowed to half volume');
    expect(alert?.reason).toContain('landing in spam');
  });
});

describe('the other alerts', () => {
  it('words reputation bounces, blocklist events and failing domains plainly', () => {
    const lastAt = new Date('2026-11-03T09:00:00Z');
    expect(reputationBlockAlert({ mailboxId, workspaceId, count: 1, lastAt }, { address: 'a@b.c' }).reason).toBe(
      'One bounce in 30 days said the receiving server refused it for its reputation or a blocklist.'
    );
    expect(reputationBlockAlert({ mailboxId, workspaceId, count: 4, lastAt }).reason).toMatch(/^4 bounces/);

    const event = { workspaceId, mailboxId, type: 'paused' as const, reason: 'blocklisted' as const, at: lastAt };
    expect(blocklistedAlert(event, { address: 'a@b.c' })).toMatchObject({ kind: 'blocklisted', address: 'a@b.c' });

    const domainId = newId();
    const failingSince = new Date('2026-10-30T00:00:00Z');
    const domain = {
      id: domainId,
      workspaceId,
      name: 'acme.example',
      dns: { state: 'failing', problems: ['Add an SPF record.', 'Add a DMARC record.'], failingSince },
    } as Domain;
    expect(dnsFailingAlert(domain)).toEqual({
      kind: 'dns_failing',
      at: failingSince,
      reason: 'Add an SPF record. Add a DMARC record.',
      workspaceId: workspaceId,
      domainId: domainId,
      domain: 'acme.example',
    });
  });

  it('sorts newest first and counts by kind', () => {
    const older = dnsFailingAlert({
      id: newId(),
      workspaceId,
      name: 'old.example',
      dns: { failingSince: new Date('2026-10-01') },
    } as Domain);
    const newer = reputationBlockAlert({ mailboxId, workspaceId, count: 2, lastAt: new Date('2026-11-01') });
    const sorted = sortAlerts([older, newer]);
    expect(sorted.map((alert) => alert.kind)).toEqual(['reputation_block', 'dns_failing']);
    expect(countAlerts(sorted)).toMatchObject({ reputation_block: 1, dns_failing: 1, mailbox_paused: 0 });
  });
});
