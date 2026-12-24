import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import type { Auth } from './auth.js';
import { AUTH } from './auth.tokens.js';
import { findAuthRoute } from './auth-routes.js';
import { Public } from './public.decorator.js';
import { sendWebResponse, toWebRequest } from './web-request.js';

/** Hands the sign-in routes we use (auth-routes.ts) to Better Auth; every other auth route is a 404. */
// Hidden from the docs: they list the allowed Better Auth routes themselves, not this catch-all.
@ApiExcludeController()
// Served at AUTH_BASE_PATH: the global /api/v1 prefix plus this.
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  // Public on purpose: signing in is how a caller gets a session. Better Auth checks tokens and origins itself.
  @Public()
  // A bare `*`: on NestJS 12 with Fastify, named wildcards (`*path`, `{*path}`) are rejected by the router at boot.
  @All('*')
  async handle(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const route = findAuthRoute(request.method, request.url);
    if (!route) throw new AppError('NOT_FOUND');
    const response = await this.auth.handler(toWebRequest(request, this.config.BETTER_AUTH_URL));
    await sendWebResponse(response, reply);
  }
}
