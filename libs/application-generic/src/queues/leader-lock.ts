import type { Redis } from 'ioredis';

// Extend or release only if we still hold the lock. Without the owner check, a process that paused past
// the expiry would delete or extend the lock another process now holds.
const EXTEND_IF_OWNER = `
if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('pexpire', KEYS[1], ARGV[2])
end
return 0`;

const RELEASE_IF_OWNER = `
if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('del', KEYS[1])
end
return 0`;

/**
 * One holder at a time across every engine process, e.g. the scheduler.
 * The lock expires on its own, so a crashed holder is replaced after `ttlMs`.
 */
export class LeaderLock {
  constructor(
    private readonly valkey: Redis,
    private readonly key: string,
    private readonly owner: string,
    private readonly ttlMs: number
  ) {}

  /** Takes the lock if it is free, or keeps it if we already hold it. Returns whether we hold it now. */
  async acquireOrRenew(): Promise<boolean> {
    const taken = await this.valkey.set(this.key, this.owner, 'PX', this.ttlMs, 'NX');
    if (taken === 'OK') return true;

    const extended = await this.valkey.eval(EXTEND_IF_OWNER, 1, this.key, this.owner, this.ttlMs);
    return extended === 1;
  }

  async release(): Promise<void> {
    await releaseIfOwner(this.valkey, this.key, this.owner);
  }
}

/** Deletes a lock key only while `owner` still holds it, so a late release never frees someone else's lock. */
export async function releaseIfOwner(valkey: Redis, key: string, owner: string): Promise<void> {
  await valkey.eval(RELEASE_IF_OWNER, 1, key, owner);
}
