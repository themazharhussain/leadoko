import type { ExecutionContext } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { IpRateGuard, PersonRateGuard } from './api-rate-limit.guard.js';
import { API_MAX_PER_IP_PER_MINUTE, API_MAX_PER_PERSON_PER_MINUTE } from './limits.js';

function fakeValkey(): Redis {
  const counts = new Map<string, number>();
  return {
    set: async (key: string) => {
      if (!counts.has(key)) counts.set(key, 0);
      return 'OK';
    },
    incr: async (key: string) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
  } as unknown as Redis;
}

const contextFor = (request: object) => ({ switchToHttp: () => ({ getRequest: () => request }) }) as ExecutionContext;

describe('IpRateGuard', () => {
  it('refuses an address past its minute allowance and leaves other addresses alone', async () => {
    const guard = new IpRateGuard(fakeValkey());
    for (let i = 0; i < API_MAX_PER_IP_PER_MINUTE; i++) await guard.canActivate(contextFor({ ip: '10.0.0.1' }));

    await expect(guard.canActivate(contextFor({ ip: '10.0.0.1' }))).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(guard.canActivate(contextFor({ ip: '10.0.0.2' }))).resolves.toBe(true);
  });
});

describe('PersonRateGuard', () => {
  it('refuses a signed-in person past their minute allowance, whatever the address', async () => {
    const guard = new PersonRateGuard(fakeValkey());
    const anna = { viewer: { userId: 'anna' }, ip: '10.0.0.1' };
    for (let i = 0; i < API_MAX_PER_PERSON_PER_MINUTE; i++) await guard.canActivate(contextFor(anna));

    await expect(guard.canActivate(contextFor({ ...anna, ip: '10.9.9.9' }))).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    await expect(guard.canActivate(contextFor({ viewer: { userId: 'ben' }, ip: '10.0.0.1' }))).resolves.toBe(true);
  });

  it('lets a request with no session through, since the session guard already decided it', async () => {
    await expect(new PersonRateGuard(fakeValkey()).canActivate(contextFor({ ip: '10.0.0.1' }))).resolves.toBe(true);
  });
});
