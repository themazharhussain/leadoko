import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../errors/error-codes.js';

/**
 * Every /admin route: the platform role super_admin, signed in with the same emailed link as everyone (docs/security.md).
 * Anyone else gets the same 404 as a route that does not exist, so admin routes never reveal themselves.
 */
@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { viewer } = context.switchToHttp().getRequest<FastifyRequest>();
    if (viewer?.role !== 'super_admin') throw new AppError('NOT_FOUND');
    return true;
  }
}
