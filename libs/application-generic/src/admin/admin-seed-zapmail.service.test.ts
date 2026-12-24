import type { Db } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import type { ZapmailClient } from '../providers/zapmail/zapmail.client.js';
import type { ListedMailbox } from '../providers/zapmail/zapmail-api.js';
import type { AuditService } from '../workspaces/audit.service.js';
import { AdminSeedZapmailService } from './admin-seed-zapmail.service.js';

// A fake Zapmail, Valkey, audit log and database: nothing leaves the test.

const SEED_ID = newId();
const ADDRESS = 'fmahmood@northbrookledger.com';

const ZAPMAIL_BOX: ListedMailbox = {
  id: 'zm-1',
  email: ADDRESS,
  domain: 'northbrookledger.com',
  username: 'fmahmood',
  firstName: 'Faisal',
  lastName: 'Mahmood',
  status: 'ACTIVE',
  password: 'secret-password',
  appPassword: 'app-password',
  totpSecret: 'totp',
  recoveryEmail: null,
};

function setup(seed: { address: string; provider: string } | null = { address: ADDRESS, provider: 'google' }) {
  const calls: string[] = [];
  const values = new Map<string, string>();
  const valkey = {
    get: async (key: string) => values.get(key) ?? null,
    set: async (key: string, value: string) => {
      values.set(key, value);
      return 'OK';
    },
  };
  const zapmail = {
    mailboxByAddress: async (address: string) => {
      calls.push(`search ${address}`);
      return address === ADDRESS ? ZAPMAIL_BOX : null;
    },
    mailboxById: async (id: string) => {
      calls.push(`by-id ${id}`);
      return id === ZAPMAIL_BOX.id ? ZAPMAIL_BOX : null;
    },
    signinCode: async (id: string) => {
      calls.push(`code ${id}`);
      return { code: '945739', expiresInS: 7 };
    },
    ownedDomains: async () => {
      calls.push('domains');
      return {
        totalPages: 1,
        domains: [{ name: 'northbrookledger.com', dmarcEmail: ADDRESS }],
      };
    },
  };
  const audits: unknown[] = [];
  const audit = {
    recordStaff: async (entry: unknown) => {
      calls.push('audit');
      audits.push(entry);
    },
  };
  const db = {
    mailbox: {
      findFirst: async ({ where }: { where: { kind?: string } }) =>
        seed && where.kind === 'seed' ? { id: SEED_ID, ...seed } : null,
    },
  };
  const service = new AdminSeedZapmailService(
    db as unknown as Db,
    zapmail as unknown as ZapmailClient,
    audit as unknown as AuditService,
    valkey as unknown as Redis
  );
  return { service, calls, audits };
}

describe('AdminSeedZapmailService', () => {
  it('shows names, username and the Admin tag, and never a secret', async () => {
    const details = await setup().service.details(SEED_ID);
    expect(details).toEqual({
      found: true,
      firstName: 'Faisal',
      lastName: 'Mahmood',
      username: 'fmahmood',
      isAdmin: true,
      hasPassword: true,
      hasLoginCode: true,
    });
    expect(JSON.stringify(details)).not.toContain('secret-password');
  });

  it('tags no Microsoft seed as admin', async () => {
    const details = await setup({ address: ADDRESS, provider: 'microsoft' }).service.details(SEED_ID);
    expect(details).toMatchObject({ isAdmin: false });
  });

  it('says so when Zapmail has no such mailbox', async () => {
    expect(await setup({ address: 'own@example.com', provider: 'google' }).service.details(SEED_ID)).toEqual({
      found: false,
    });
  });

  it('files the audit entry before it asks Zapmail for a password', async () => {
    const { service, calls, audits } = setup();
    expect(await service.password(SEED_ID, 'user-1', 'req-1')).toBe('secret-password');
    expect(calls.indexOf('audit')).toBeLessThan(calls.findIndex((call) => call.startsWith('by-id')));
    expect(audits).toEqual([
      {
        userId: 'user-1',
        action: 'admin.seed.password_viewed',
        targetId: SEED_ID,
        details: { address: ADDRESS },
        requestId: 'req-1',
      },
    ]);
  });

  it('reuses the mailbox id it found, so refreshing the code does not search again', async () => {
    const { service, calls } = setup();
    await service.details(SEED_ID);
    expect(await service.loginCode(SEED_ID)).toEqual({ code: '945739', expiresInS: 7 });
    await service.loginCode(SEED_ID);
    expect(calls.filter((call) => call.startsWith('search'))).toHaveLength(1);
  });

  it('refuses anything that is not one of our seeds', async () => {
    const { service } = setup(null);
    await expect(service.details(SEED_ID)).rejects.toThrow();
    await expect(service.password(SEED_ID, 'user-1')).rejects.toThrow();
  });
});
