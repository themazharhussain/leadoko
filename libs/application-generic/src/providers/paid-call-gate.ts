import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { VALKEY } from '../queues/valkey.module.js';
import type { UsageProvider } from '../usage/usage-ledger.schema.js';
import { CLAUDE_RATE, HUNTER_RATE, MILLIONVERIFIER_RATE, RATE_WAIT_MAX_MS, RATE_WAIT_STEP_MS } from './limits.js';

export type RateLimit = { perSecond: number; perMinute: number };

const RATES: Record<UsageProvider, RateLimit> = {
  hunter: HUNTER_RATE,
  millionverifier: MILLIONVERIFIER_RATE,
  claude: CLAUDE_RATE,
};

/** Hands out `now` and `sleep`, so the gate's tests run without a clock. */
export type GateClock = { now: () => number; sleep: (ms: number) => Promise<void> };
export const GATE_CLOCK = Symbol('GATE_CLOCK');

const realClock: GateClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/**
 * What every paid provider client passes through before a call: the one switch that stops all paid calls
 * (PAID_CALLS_DISABLED, outreach.md §8) and the provider's rate limit. A provider limits each account, and every
 * workspace has its own key, so the limit is counted per workspace in Valkey, shared by every engine.
 */
@Injectable()
export class PaidCallGate {
  private readonly clock: GateClock;

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'PAID_CALLS_DISABLED'>,
    @Inject(VALKEY) private readonly valkey: Pick<Redis, 'incr' | 'expire'>,
    @Optional() @Inject(GATE_CLOCK) clock: GateClock | null = null
  ) {
    this.clock = clock ?? realClock;
  }

  get paidCallsOff(): boolean {
    return this.config.PAID_CALLS_DISABLED;
  }

  /** Throws PAID_CALLS_OFF when the switch is on, then waits for a slot in the workspace's bucket or throws. */
  async open(provider: UsageProvider, workspaceId: string): Promise<void> {
    if (this.config.PAID_CALLS_DISABLED) throw new AppError('PAID_CALLS_OFF');
    const rate = RATES[provider];
    const start = this.clock.now();
    while (true) {
      if (await this.takeSlot(provider, workspaceId, rate)) return;
      if (this.clock.now() - start >= RATE_WAIT_MAX_MS) throw new AppError('PROVIDER_RATE_LIMITED');
      await this.clock.sleep(RATE_WAIT_STEP_MS);
    }
  }

  // Counted before the call, so a failed call still counts: the bucket bounds requests, never undercounts them.
  private async takeSlot(provider: UsageProvider, workspaceId: string, rate: RateLimit): Promise<boolean> {
    const now = this.clock.now();
    const second = `rate:${workspaceId}:${provider}:s:${Math.floor(now / 1000)}`;
    const minute = `rate:${workspaceId}:${provider}:m:${Math.floor(now / 60_000)}`;
    const inSecond = await this.valkey.incr(second);
    if (inSecond === 1) await this.valkey.expire(second, 2);
    const inMinute = await this.valkey.incr(minute);
    if (inMinute === 1) await this.valkey.expire(minute, 120);
    return inSecond <= rate.perSecond && inMinute <= rate.perMinute;
  }
}

/** Why an AI feature is off, for our logs only (AppError.detail). */
export function aiOffBecause(): string {
  return 'PAID_CALLS_DISABLED is true';
}
