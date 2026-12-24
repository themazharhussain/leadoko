import { describe, expect, it } from 'vitest';
import { type AlertMailbox, buildAlerts } from './alerts.js';

const healthy: AlertMailbox = {
  id: 'm1',
  address: 'anna@acme.com',
  status: 'warming',
  band: 'healthy',
  state: 'normal',
};

describe('buildAlerts', () => {
  it('says nothing when every inbox and domain is fine', () => {
    expect(
      buildAlerts({
        mailboxes: [healthy],
        domains: [{ id: 'd1', name: 'acme.com', health: 'green', problems: [] }],
        events: [],
      })
    ).toEqual([]);
  });

  it('turns a bounce pause into plain words with the next step from the health email', () => {
    const [alert] = buildAlerts({
      mailboxes: [{ ...healthy, status: 'paused', band: 'quarantined', state: 'paused', reason: 'bounces_high' }],
      domains: [],
      events: [],
    });

    expect(alert).toMatchObject({
      id: 'mailbox:m1:paused',
      level: 'red',
      title: 'Inbox paused: anna@acme.com, bounces too high',
      mailboxId: 'm1',
    });
    expect(alert?.text).toContain('paused for 7 days because too many of the emails it sent have bounced');
    expect(alert?.nextStep).toContain('Check the addresses this inbox has been sending to');
  });

  it('tells the owner there is nothing to do for a spam slow-down, and to check blocklists after a reputation bounce', () => {
    const alerts = buildAlerts({
      mailboxes: [
        { ...healthy, band: 'throttled', state: 'slow', reason: 'spam_landing' },
        { ...healthy, id: 'm2', address: 'ben@acme.com', band: 'blocked', state: 'paused', reason: 'blocklisted' },
      ],
      domains: [],
      events: [],
    });

    expect(alerts.map((alert) => alert.level)).toEqual(['red', 'amber']);
    expect(alerts[1]).toMatchObject({ title: 'Inbox slowed: anna@acme.com, too much landing in spam' });
    expect(alerts[1]?.nextStep).toContain('Nothing to do');
    expect(alerts[0]?.nextStep).toContain('mxtoolbox.com');
  });

  it('asks for a sign-in when the provider refuses ours', () => {
    const [alert] = buildAlerts({ mailboxes: [{ ...healthy, status: 'reconnect' }], domains: [], events: [] });

    expect(alert).toMatchObject({ level: 'red', title: 'Inbox stopped: anna@acme.com needs signing in again' });
    expect(alert?.nextStep).toContain('sign in to it again');
  });

  it('shows broken records as red with the fixes, and unconfirmed ones as amber', () => {
    const alerts = buildAlerts({
      mailboxes: [],
      domains: [
        { id: 'd1', name: 'acme.com', health: 'red', problems: ['No SPF record. Add a TXT record.'] },
        { id: 'd2', name: 'acme.co.uk', health: 'amber', problems: [] },
      ],
      events: [],
    });

    expect(alerts[0]).toMatchObject({
      level: 'red',
      title: 'Email records broken on acme.com',
      text: 'No SPF record. Add a TXT record.',
      domainId: 'd1',
    });
    expect(alerts[1]).toMatchObject({ level: 'amber', title: 'Email records need a look on acme.co.uk' });
  });

  it('mentions a recovery as news, unless the inbox has since been slowed again', () => {
    const at = new Date('2026-11-02T10:00:00Z');
    const recovered = buildAlerts({
      mailboxes: [healthy],
      domains: [],
      events: [{ mailboxId: 'm1', type: 'recovered', at }],
    });
    expect(recovered).toEqual([
      expect.objectContaining({ level: 'info', at, title: 'Warm-up back to normal for anna@acme.com' }),
    ]);

    const slowedAgain = buildAlerts({
      mailboxes: [{ ...healthy, band: 'throttled', state: 'slow', reason: 'spam_landing' }],
      domains: [],
      events: [{ mailboxId: 'm1', type: 'recovered', at }],
    });
    expect(slowedAgain.map((alert) => alert.level)).toEqual(['amber']);
  });
});
