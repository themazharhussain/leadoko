import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { LeaderLock } from '@leadoko/application-generic/queues/leader-lock';
import { VALKEY } from '@leadoko/application-generic/queues/valkey.module';
import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { type EngineRole, parseEngineRoles } from './engine-roles.js';

const HEARTBEAT_MS = 60_000;
const LOCK_RENEW_MS = 10_000;
// Three missed renewals before another engine may take over, so a slow tick never causes a handover.
const LOCK_TTL_MS = LOCK_RENEW_MS * 3;
const SCHEDULER_LOCK_KEY = 'lock:scheduler';

/** Logs that this engine is alive and, for the scheduler role, keeps the single-leader lock. */
@Injectable()
export class EngineHeartbeat implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(EngineHeartbeat.name);
  private readonly roles: Set<EngineRole>;
  private readonly lock: LeaderLock;
  private timers: NodeJS.Timeout[] = [];
  private isLeader = false;

  constructor(@Inject(APP_CONFIG) config: AppConfig, @Inject(VALKEY) valkey: Redis) {
    this.roles = parseEngineRoles(config.ENGINE_ROLES);
    this.lock = new LeaderLock(valkey, SCHEDULER_LOCK_KEY, config.ENGINE_NODE_ID, LOCK_TTL_MS);
  }

  onApplicationBootstrap(): void {
    this.logger.log({ roles: [...this.roles] }, 'Engine started');
    // Debug, not info: once a minute is 1,440 lines a day that only matter when chasing a stuck engine.
    this.timers.push(setInterval(() => this.logger.debug({ isLeader: this.isLeader }, 'Engine alive'), HEARTBEAT_MS));

    if (this.roles.has('scheduler')) {
      void this.renewLeadership();
      this.timers.push(setInterval(() => void this.renewLeadership(), LOCK_RENEW_MS));
    }
  }

  async onApplicationShutdown(): Promise<void> {
    for (const timer of this.timers) clearInterval(timer);
    // Releasing on a clean stop lets the standby take over now instead of after the lock expires.
    if (this.isLeader) await this.lock.release();
  }

  private async renewLeadership(): Promise<void> {
    try {
      const isLeader = await this.lock.acquireOrRenew();
      if (isLeader !== this.isLeader) {
        this.logger.log(isLeader ? 'Became scheduler leader' : 'Lost scheduler leadership');
      }
      this.isLeader = isLeader;
    } catch (error) {
      // Valkey unreachable: we cannot prove we hold the lock, so we must act as if we do not.
      this.isLeader = false;
      this.logger.error({ err: error }, 'Could not renew scheduler lock');
    }
  }
}
