import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { AppError } from '../errors/error-codes.js';
import { VALKEY } from '../queues/valkey.module.js';
import { API_MAX_PER_IP_PER_MINUTE, API_MAX_PER_PERSON_PER_MINUTE, PUBLIC_ROUTE_WINDOW_SECONDS } from './limits.js';

/**
 * The first guard on every route: counts the call against the caller's address, signed in or not. `request.ip` is
 * the address our own proxy saw (trustProxy in app-setup), so a forged header cannot buy a fresh bucket.
 */
@Injectable()
export class IpRateGuard implements CanActivate {
  constructor(@Inject(VALKEY) private readonly valkey: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { ip } = context.switchToHttp().getRequest<FastifyRequest>();
    if (await isOverLimit(this.valkey, `api:ip:${ip}`, API_MAX_PER_IP_PER_MINUTE, PUBLIC_ROUTE_WINDOW_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
    return true;
  }
}

/** Runs right after the session check: counts the call against the signed-in person, so one account cannot hammer us. */
@Injectable()
export class PersonRateGuard implements CanActivate {
  constructor(@Inject(VALKEY) private readonly valkey: Redis) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { viewer } = context.switchToHttp().getRequest<FastifyRequest>();
    if (!viewer) return true;
    const key = `api:person:${viewer.userId}`;
    if (await isOverLimit(this.valkey, key, API_MAX_PER_PERSON_PER_MINUTE, PUBLIC_ROUTE_WINDOW_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
    return true;
  }
}
