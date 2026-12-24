import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { AppError } from '../errors/error-codes.js';
import { PUBLIC_ROUTE_MAX_PER_MINUTE, PUBLIC_ROUTE_WINDOW_SECONDS } from './limits.js';

/**
 * Counts one call to a public route against the caller's address and refuses with RATE_LIMITED when it is over. Per
 * address only, because there is no workspace before the session is checked. `ip` is request.ip, the address our own
 * proxy saw, so a forged header cannot dodge it.
 */
export async function refuseOverPublicLimit(valkey: Redis, route: string, ip: string): Promise<void> {
  if (await isOverLimit(valkey, `public:${route}:ip:${ip}`, PUBLIC_ROUTE_MAX_PER_MINUTE, PUBLIC_ROUTE_WINDOW_SECONDS)) {
    throw new AppError('RATE_LIMITED');
  }
}
