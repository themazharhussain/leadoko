import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { refuseOverPublicLimit } from '../http/public-route-limit.js';
import { ConnectLimiter } from './connect-limiter.js';
import { CONNECT_ATTEMPTS_PER_HOUR, HOST_LOOKUPS_PER_HOUR, IMPORTS_PER_HOUR } from './limits.js';

/** Just the two calls isOverLimit makes, counting in memory. */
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

describe('ConnectLimiter', () => {
  it('refuses a workspace after its hourly connect attempts, whatever the address', async () => {
    const limiter = new ConnectLimiter(fakeValkey());
    for (let i = 0; i < CONNECT_ATTEMPTS_PER_HOUR; i++) await limiter.countConnect('w1', `10.0.0.${i}`);

    await expect(limiter.countConnect('w1', '10.9.9.9')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(limiter.countConnect('w2', '10.9.9.8')).resolves.toBeUndefined();
  });

  it('refuses an address after its hourly connect attempts, whatever the workspace', async () => {
    const limiter = new ConnectLimiter(fakeValkey());
    for (let i = 0; i < CONNECT_ATTEMPTS_PER_HOUR; i++) await limiter.countConnect(`w${i}`, '10.0.0.1');

    await expect(limiter.countConnect('fresh', '10.0.0.1')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('allows only a few imports an hour, counted apart from connects', async () => {
    const limiter = new ConnectLimiter(fakeValkey());
    for (let i = 0; i < IMPORTS_PER_HOUR; i++) await limiter.countImport('w1', '10.0.0.1');

    await expect(limiter.countImport('w1', '10.0.0.1')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(limiter.countConnect('w1', '10.0.0.1')).resolves.toBeUndefined();
  });

  it('counts who-hosts-this lookups apart from connects', async () => {
    const limiter = new ConnectLimiter(fakeValkey());
    for (let i = 0; i < HOST_LOOKUPS_PER_HOUR; i++) await limiter.countLookup('w1', '10.0.0.1');

    await expect(limiter.countLookup('w1', '10.0.0.1')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(limiter.countConnect('w1', '10.0.0.1')).resolves.toBeUndefined();
  });
});

describe('refuseOverPublicLimit', () => {
  it('counts each route and address on its own', async () => {
    const valkey = fakeValkey();
    for (let i = 0; i < 120; i++) await refuseOverPublicLimit(valkey, 'health', '10.0.0.1');

    await expect(refuseOverPublicLimit(valkey, 'health', '10.0.0.1')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await expect(refuseOverPublicLimit(valkey, 'health', '10.0.0.2')).resolves.toBeUndefined();
    await expect(refuseOverPublicLimit(valkey, 'google-callback', '10.0.0.1')).resolves.toBeUndefined();
  });
});
