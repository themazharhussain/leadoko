import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { AppError } from '../errors/error-codes.js';
import { VALKEY } from '../queues/valkey.module.js';
import {
  CONNECT_ATTEMPTS_PER_HOUR,
  CONNECT_WINDOW_SECONDS,
  HOST_LOOKUPS_PER_HOUR,
  IMPORTS_PER_HOUR,
} from './limits.js';

/** Rate limits for the routes that make us connect to a mail server. */
@Injectable()
export class ConnectLimiter {
  constructor(@Inject(VALKEY) private readonly valkey: Redis) {}

  /** One connect attempt, counted against the workspace and the caller's address (request.ip, set by our own proxy). */
  async countConnect(workspaceId: string, ip: string): Promise<void> {
    await this.refuseOver('connect', workspaceId, ip, CONNECT_ATTEMPTS_PER_HOUR, CONNECT_WINDOW_SECONDS);
  }

  async countImport(workspaceId: string, ip: string): Promise<void> {
    await this.refuseOver('import', workspaceId, ip, IMPORTS_PER_HOUR, CONNECT_WINDOW_SECONDS);
  }

  /** One "who hosts this address" lookup, which asks DNS about a domain the caller chose. */
  async countLookup(workspaceId: string, ip: string): Promise<void> {
    await this.refuseOver('host-lookup', workspaceId, ip, HOST_LOOKUPS_PER_HOUR, CONNECT_WINDOW_SECONDS);
  }

  // Both counters always move, so spreading attempts over several workspaces or addresses buys nothing.
  private async refuseOver(kind: string, workspaceId: string, ip: string, max: number, windowSeconds: number) {
    const overWorkspace = await isOverLimit(this.valkey, `${kind}:workspace:${workspaceId}`, max, windowSeconds);
    const overIp = await isOverLimit(this.valkey, `${kind}:ip:${ip}`, max, windowSeconds);
    if (overWorkspace || overIp) throw new AppError('RATE_LIMITED');
  }
}
