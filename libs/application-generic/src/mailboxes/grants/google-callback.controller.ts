import { Controller, Get, Inject, Logger, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import type { Auth } from '../../auth/auth.js';
import { AUTH } from '../../auth/auth.tokens.js';
import { Public } from '../../auth/public.decorator.js';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { refuseOverPublicLimit } from '../../http/public-route-limit.js';
import { VALKEY } from '../../queues/valkey.module.js';
import { WorkspacesService } from '../../workspaces/workspaces.service.js';
import { googleSignIn } from '../connect-methods.js';
import { adminSignIn } from '../google/google-admin-signin.js';
import { GrantsService } from './grants.service.js';
import { signedInMember } from './oauth-callback.js';
import { OAuthStateStore } from './oauth-state.js';

// Where the app shows the result. The frontend reads `grant` and `provider`, plus `active` or `error`, from the query.
const RESULT_PATH = '/email-accounts';

type CallbackQuery = { code?: string; state?: string; error?: string };

/** Where Google sends the browser back after the domain's admin signs in (docs/sending.md, Whole company). */
@ApiExcludeController()
@Controller('mailboxes/google')
export class GoogleCallbackController {
  private readonly logger = new Logger(GoogleCallbackController.name);

  constructor(
    private readonly grants: GrantsService,
    private readonly workspaces: WorkspacesService,
    private readonly states: OAuthStateStore,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  // Public on purpose: Google's redirect lands here. It checks the session itself, and every outcome is a redirect
  // back to the app, never an error page.
  @Public()
  @Get('callback')
  async callback(@Query() query: CallbackQuery, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const outcome = await this.handle(query, request).catch((error: unknown) => {
      if (!(error instanceof AppError)) {
        this.logger.error({ err: error }, 'Google admin sign-in failed');
        return { provider: 'google', error: 'INTERNAL' };
      }
      this.logger.warn({ code: error.code, reason: error.detail }, 'Google admin sign-in refused');
      return { provider: 'google', error: error.code };
    });
    const target = new URL(RESULT_PATH, this.config.CUSTOMER_URL);
    for (const [key, value] of Object.entries(outcome)) target.searchParams.set(key, value);
    await reply.redirect(target.toString(), 302);
  }

  private async handle(query: CallbackQuery, request: FastifyRequest): Promise<Record<string, string>> {
    await refuseOverPublicLimit(this.valkey, 'google-callback', request.ip);
    const state = query.state ? await this.states.consume(query.state) : null;
    if (state?.purpose !== 'google_admin') {
      throw new AppError('CONNECT_EXPIRED', undefined, 'link already used, older than 10 minutes, or not ours');
    }
    const workspace = await signedInMember(this.auth, this.workspaces, request, state);
    if (query.error) throw new AppError('CONNECT_CANCELLED', undefined, `Google returned an error: ${query.error}`);
    const app = googleSignIn(this.config);
    if (!app || !query.code) throw new AppError('CONNECT_METHOD_OFF');

    const admin = await adminSignIn(app, query.code, state.nonce, state.domain);
    const grant = await this.grants.connectWithAdminSignIn(workspace, state.userId, admin);
    return { grant: grant.id, provider: 'google', ...(grant.status === 'active' ? { active: 'true' } : {}) };
  }
}
