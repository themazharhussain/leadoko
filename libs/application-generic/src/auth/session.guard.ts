import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../errors/error-codes.js';
import type { Auth } from './auth.js';
import { AUTH } from './auth.tokens.js';
import { IS_PUBLIC } from './public.decorator.js';

/** Runs on every route. Deny by default: without a valid session the request stops here, unless marked @Public. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;

    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) throw new AppError('UNAUTHENTICATED');

    request.viewer = {
      userId: session.user.id,
      email: session.user.email,
      name: session.user.name,
      // Anything other than the exact staff value, including a missing one, is an ordinary user.
      role: session.user.role === 'super_admin' ? 'super_admin' : 'user',
    };
    request.viewerSession = { id: session.session.id };
    return true;
  }
}
