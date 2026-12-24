import { createHash } from 'node:crypto';
import type { Redis } from 'ioredis';

// Per address and per IP: up to 10 links a minute and 30 an hour. Enough for a person whose email was slow, too few to
// flood someone's inbox or to use our mail server against them.
const LINK_LIMITS = [
  { name: 'minute', max: 10, windowSeconds: 60 },
  { name: 'hour', max: 30, windowSeconds: 60 * 60 },
] as const;

export type LinkLimitBreach = { limitedBy: 'email' | 'ip'; retryAfterSeconds: number };

/**
 * Counts one link request against the address and the IP, in every window. All counters always move, so switching
 * between the sign-in and sign-up pages buys nothing. Returns which limit was passed and when its window ends (the
 * longest wait when several are), or null when the link may be sent. An unknown IP (no trusted forwarded header) is
 * limited by address only, so one shared bucket never blocks everyone.
 */
export async function countLinkRequest(
  valkey: Redis,
  email: string,
  ip: string | null
): Promise<LinkLimitBreach | null> {
  const subjects: { limitedBy: 'email' | 'ip'; id: string }[] = [
    { limitedBy: 'email', id: `email:${sha256(email)}` },
    ...(ip ? [{ limitedBy: 'ip' as const, id: `ip:${ip}` }] : []),
  ];
  let breach: LinkLimitBreach | null = null;
  for (const subject of subjects) {
    for (const limit of LINK_LIMITS) {
      const key = `auth:link:${limit.name}:${subject.id}`;
      if (!(await isOverLimit(valkey, key, limit.max, limit.windowSeconds))) continue;
      const retryAfterSeconds = await secondsLeft(valkey, key, limit.windowSeconds);
      if (!breach || retryAfterSeconds > breach.retryAfterSeconds)
        breach = { limitedBy: subject.limitedBy, retryAfterSeconds };
    }
  }
  return breach;
}

/** "Try again in 3 minutes": rounded up, never under one minute. */
export function minutesToWait(retryAfterSeconds: number): number {
  return Math.max(1, Math.ceil(retryAfterSeconds / 60));
}

async function secondsLeft(valkey: Redis, key: string, windowSeconds: number): Promise<number> {
  const ttl = await valkey.ttl(key);
  // A key without an end cannot exist (isOverLimit sets it first), but a whole window is the safe answer.
  return ttl > 0 ? ttl : windowSeconds;
}

/**
 * Counts one call against a fixed window and says whether it went over. Shared by every rate limit that sends mail
 * (sign-in links, team invites), so they all behave the same way.
 */
export async function isOverLimit(valkey: Redis, key: string, max: number, windowSeconds: number): Promise<boolean> {
  // The window is set before counting, so a crash between the two can never leave a limit without an end.
  await valkey.set(key, '0', 'EX', windowSeconds, 'NX');
  return (await valkey.incr(key)) > max;
}

// Addresses are personal data, so Valkey keys hold a hash of them, never the address itself.
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
