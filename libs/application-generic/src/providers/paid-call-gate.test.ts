import { describe, expect, it } from 'vitest';
import { RATE_WAIT_MAX_MS } from './limits.js';
import { PaidCallGate } from './paid-call-gate.js';

const WORKSPACE = '0197a1c2-0000-7000-8000-000000000001';
const OTHER_WORKSPACE = '0197a1c2-0000-7000-8000-000000000002';

// A Valkey of counters and a clock that can be moved by hand.
function fakeWorld(startMs = 1_700_000_000_000) {
  const counters = new Map<string, number>();
  let now = startMs;
  const valkey = {
    incr: async (key: string) => {
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);
      return next;
    },
    expire: async () => 1,
  };
  const clock = {
    now: () => now,
    sleep: async (ms: number) => {
      now += ms;
    },
  };
  return { valkey, clock };
}

describe('PaidCallGate', () => {
  it('refuses every paid call while PAID_CALLS_DISABLED is true', async () => {
    const { valkey, clock } = fakeWorld();
    const gate = new PaidCallGate({ PAID_CALLS_DISABLED: true }, valkey, clock);
    await expect(gate.open('hunter', WORKSPACE)).rejects.toMatchObject({ code: 'PAID_CALLS_OFF' });
    expect(gate.paidCallsOff).toBe(true);
  });

  it('lets calls through up to the per-second limit, then waits for the next second', async () => {
    const { valkey, clock } = fakeWorld();
    const gate = new PaidCallGate({ PAID_CALLS_DISABLED: false }, valkey, clock);
    for (let i = 0; i < 5; i += 1) await gate.open('hunter', WORKSPACE);
    const before = clock.now();
    await gate.open('hunter', WORKSPACE);
    expect(clock.now() - before).toBeGreaterThan(0);
    expect(clock.now() - before).toBeLessThanOrEqual(RATE_WAIT_MAX_MS);
  });

  it('gives up after the wait limit when the minute bucket is full', async () => {
    const { valkey, clock } = fakeWorld();
    const gate = new PaidCallGate({ PAID_CALLS_DISABLED: false }, valkey, clock);
    for (let i = 0; i < 50; i += 1) {
      await gate.open('hunter', WORKSPACE);
      if (i % 5 === 4) await clock.sleep(1000);
    }
    await expect(gate.open('hunter', WORKSPACE)).rejects.toMatchObject({ code: 'PROVIDER_RATE_LIMITED' });
  });

  it('counts each workspace on its own, since each brings its own provider account', async () => {
    const { valkey, clock } = fakeWorld();
    const gate = new PaidCallGate({ PAID_CALLS_DISABLED: false }, valkey, clock);
    for (let i = 0; i < 5; i += 1) await gate.open('hunter', WORKSPACE);
    const before = clock.now();
    await gate.open('hunter', OTHER_WORKSPACE);
    expect(clock.now() - before).toBe(0);
  });
});
