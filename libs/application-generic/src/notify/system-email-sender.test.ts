import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import { systemEmailJobOptions } from './system-email-job.js';
import { SystemEmailSender } from './system-email-sender.js';
import type { SystemEmail, SystemMailer } from './system-mailer.js';

// An in-memory Valkey with the two commands the sender uses, and a mailer that records or fails.
function fakes(failures = 0) {
  const keys = new Map<string, string>();
  const sent: SystemEmail[] = [];
  let failuresLeft = failures;
  const valkey = {
    set: async (key: string, value: string, ..._options: unknown[]) => {
      if (keys.has(key)) return null;
      keys.set(key, value);
      return 'OK';
    },
    del: async (key: string) => (keys.delete(key) ? 1 : 0),
  } as unknown as Redis;
  const mailer: SystemMailer = {
    send: async (email) => {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error('provider down');
      }
      sent.push(email);
    },
  };
  const sender = new SystemEmailSender(valkey, mailer, {
    WEB_URL: 'https://example.com',
    CUSTOMER_URL: 'https://example.com',
  } as AppConfig);
  return { sender, sent, keys };
}

const job = (key = 'mailbox/ready|m1|u1') => ({
  key,
  name: 'mailbox/ready',
  to: 'anna@acme.com',
  values: { mailbox_email: 'anna@acme.com', health_score: '98', inbox_rate: '97' },
});

describe('SystemEmailSender', () => {
  it('sends a key once: the same job again, or a second engine, sends nothing', async () => {
    const { sender, sent } = fakes();

    expect(await sender.send(job())).toBe('sent');
    expect(await sender.send(job())).toBe('already_sent');
    expect(await sender.send(job())).toBe('already_sent');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.subject).toBe('anna@acme.com is ready to fly');
  });

  it('sends a different key: another mailbox or another person is another email', async () => {
    const { sender, sent } = fakes();

    await sender.send(job('mailbox/ready|m1|u1'));
    await sender.send(job('mailbox/ready|m1|u2'));
    await sender.send(job('mailbox/ready|m2|u1'));
    expect(sent).toHaveLength(3);
  });

  it('frees the key when the provider fails, so the retry sends it, once', async () => {
    const { sender, sent, keys } = fakes(1);

    await expect(sender.send(job())).rejects.toThrow('provider down');
    expect(keys.size).toBe(0);
    expect(await sender.send(job())).toBe('sent');
    expect(await sender.send(job())).toBe('already_sent');
    expect(sent).toHaveLength(1);
  });

  it('drops a payload no release ever queued, without sending or retrying', async () => {
    const { sender, sent } = fakes();

    expect(await sender.send({ key: 'x', name: 'not-an-email', to: 'anna@acme.com', values: {} })).toBe('dropped');
    expect(sent).toHaveLength(0);
  });

  it('gives the same key the same job id, so queueing it twice keeps one job', () => {
    expect(systemEmailJobOptions('a|b').jobId).toBe(systemEmailJobOptions('a|b').jobId);
    expect(systemEmailJobOptions('a|b').jobId).not.toBe(systemEmailJobOptions('a|c').jobId);
    expect(systemEmailJobOptions('a|b').jobId).not.toContain(':');
  });
});
