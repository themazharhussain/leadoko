import { randomBytes } from 'node:crypto';
import type { Db } from '@leadoko/dal/db';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import type { MailboxNewsService } from '../health/mailbox-news.service.js';
import type { AuditService } from '../workspaces/audit.service.js';
import type { DomainsService } from './domains/domains.service.js';
import type { MailboxUsageService } from './mailbox-usage.service.js';
import { MailboxesService } from './mailboxes.service.js';

type Created = { displayName?: string; address: string };

/** Connects one Microsoft inbox against a scripted database and reports what was stored. */
async function connectWithName(name: string): Promise<Created | undefined> {
  let created: Created | undefined;
  const db = {
    mailbox: {
      findFirst: async () => null,
      create: async ({ data }: { data: Created }) => {
        created = data;
        return { id: 'm1', kind: 'client', status: 'ready', provider: 'microsoft', auth: 'oauth', ...data };
      },
    },
  } as unknown as Db;
  const service = new MailboxesService(
    db,
    { record: async () => undefined } as unknown as AuditService,
    { attachMailbox: async () => null } as unknown as DomainsService,
    {} as MailboxUsageService,
    { ready: async () => undefined } as unknown as MailboxNewsService,
    { MAILBOX_ENCRYPTION_KEY: randomBytes(32).toString('base64') } as AppConfig
  );
  await service.connectMicrosoft({
    workspace: { id: 'w1', role: 'owner' },
    userId: 'u1',
    address: 'person@example.com',
    displayName: name,
    refreshToken: 'refresh',
  });
  return created;
}

describe('a provider-supplied display name', () => {
  it('is cleaned of invisible characters and extra spaces, never refused', async () => {
    expect((await connectWithName('  Ada\u200b   Lovelace ')) ?? {}).toMatchObject({ displayName: 'Ada Lovelace' });
  });

  it('is left out when it cannot be shown to other people, and the inbox still connects', async () => {
    const created = await connectWithName('Visit acme.com now');

    expect(created?.address).toBe('person@example.com');
    expect(created?.displayName).toBeUndefined();
  });
});
