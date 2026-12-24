import { Controller, Get, Inject, Logger, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Auth } from '../../auth/auth.js';
import { AUTH } from '../../auth/auth.tokens.js';
import { Public } from '../../auth/public.decorator.js';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { WorkspacesService } from '../../workspaces/workspaces.service.js';
import { microsoftApp } from '../connect-methods.js';
import { MailboxesService } from '../mailboxes.service.js';
import { orgConsentUrl } from '../microsoft/microsoft-org.js';
import { provenOrgAdmin } from '../microsoft/microsoft-org-admin.js';
import {
  exchangeCode,
  microsoftReason,
  missingScopes,
  readSignedInProfile,
  signInErrorKind,
} from '../microsoft/microsoft-signin.js';
import { receivingHost } from '../provider-detect.js';
import { GrantsService } from './grants.service.js';
import { signedInMember, signedInSuperAdmin } from './oauth-callback.js';
import { OAuthStateStore } from './oauth-state.js';

// Where the app shows the result. The frontend reads `connected`, `grant` or `error` from the query.
const RESULT_PATH = '/email-accounts';
// A seed connect belongs to a super admin, so its result lands on the admin Seeds page (docs/admin.md).
const SEED_RESULT_PATH = '/admin/seeds';
// An outcome holding this key sends the browser on to Microsoft's approval page instead of back to the app.
const NEXT_URL = 'nextUrl';
// An outcome holding this key picks the page to land on; it is stripped before the rest become query params.
const TARGET_PATH = '_target';

type CallbackQuery = {
  code?: string;
  state?: string;
  error?: string;
  error_description?: string;
  error_subcode?: string;
  tenant?: string;
  admin_consent?: string;
};

/** Where Microsoft sends the browser back after sign-in or admin consent (docs/connect.md). */
@ApiExcludeController()
@Controller('mailboxes/microsoft')
export class MicrosoftCallbackController {
  private readonly logger = new Logger(MicrosoftCallbackController.name);

  constructor(
    private readonly mailboxes: MailboxesService,
    private readonly grants: GrantsService,
    private readonly workspaces: WorkspacesService,
    private readonly states: OAuthStateStore,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  // Public on purpose: Microsoft's redirect lands here. It checks the session itself, and every outcome is a
  // redirect back to the app, never an error page.
  @Public()
  @Get('callback')
  async callback(@Query() query: CallbackQuery, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const outcome: Record<string, string> = await this.handle(query, request).catch((error: unknown) => {
      if (!(error instanceof AppError)) {
        this.logger.error({ err: error }, 'Microsoft callback failed');
        return { error: 'INTERNAL' };
      }
      // Several causes share one customer-facing code, so the log says which it was.
      this.logger.warn({ code: error.code, reason: error.detail }, 'Microsoft connect refused');
      return { error: error.code };
    });
    const next = outcome[NEXT_URL];
    if (next) return reply.redirect(next, 302);
    // A seed connect lands back on the admin app; everything else on the customer dashboard.
    const target = outcome[TARGET_PATH]
      ? new URL(outcome[TARGET_PATH], this.config.ADMIN_URL)
      : new URL(RESULT_PATH, this.config.CUSTOMER_URL);
    for (const [key, value] of Object.entries(outcome)) {
      if (!key.startsWith('_')) target.searchParams.set(key, value);
    }
    await reply.redirect(target.toString(), 302);
  }

  private async handle(query: CallbackQuery, request: FastifyRequest): Promise<Record<string, string>> {
    // An admin who approved from the link we gave a customer: nothing to save, just thank them.
    if (query.state === 'admin-approval') {
      return query.admin_consent === 'True' ? { approved: 'microsoft' } : { error: 'MICROSOFT_ADMIN_APPROVAL_NEEDED' };
    }

    const state = query.state ? await this.states.consume(query.state) : null;
    if (!state) {
      throw new AppError('CONNECT_EXPIRED', undefined, 'link already used, older than 10 minutes, or not ours');
    }
    // Seeds are Leadoko's own: a super admin connects them into the one seed workspace, authorised by platform role.
    const seed = 'seed' in state ? Boolean(state.seed) : false;
    const landing: Record<string, string> = seed ? { [TARGET_PATH]: SEED_RESULT_PATH } : {};
    const workspace = seed
      ? await signedInSuperAdmin(this.auth, request, state)
      : await signedInMember(this.auth, this.workspaces, request, state);

    if (query.error) {
      const kind = signInErrorKind(query.error, query.error_description ?? '', query.error_subcode);
      throw new AppError(
        kind === 'admin'
          ? 'MICROSOFT_ADMIN_APPROVAL_NEEDED'
          : kind === 'cancelled'
            ? 'CONNECT_CANCELLED'
            : 'CONNECT_EXPIRED',
        undefined,
        `Microsoft returned an error: ${microsoftReason(query)}`
      );
    }

    if (state.purpose === 'google_admin')
      throw new AppError('CONNECT_EXPIRED', undefined, 'a Google state at the Microsoft callback');
    if (state.purpose === 'microsoft_org_admin') {
      const app = microsoftApp(this.config);
      if (!app || !query.code) throw new AppError('CONNECT_EXPIRED', undefined, 'an admin sign-in with no code');
      try {
        const admin = await provenOrgAdmin(app, query.code, state.verifier);
        await this.grants.recordMicrosoftAdmin(workspace, state.userId, state.grantId, admin);
      } catch (error) {
        if (error instanceof AppError)
          return { ...landing, grant: state.grantId, provider: 'microsoft', error: error.code };
        throw error;
      }
      const approval = await this.states.create({
        purpose: 'microsoft_org',
        userId: state.userId,
        workspaceId: state.workspaceId,
        grantId: state.grantId,
        ...(seed ? { seed: true } : {}),
      });
      return { [NEXT_URL]: orgConsentUrl(app, approval) };
    }
    if (state.purpose === 'microsoft_org') {
      if (query.admin_consent !== 'True' || !query.tenant) throw new AppError('GRANT_NOT_APPROVED');
      const grantId = state.grantId;
      // Every refusal comes back with the connection, so the app reopens it with the reason.
      try {
        await this.grants.recordMicrosoftConsent(workspace, grantId, query.tenant);
        await this.grants.check(workspace, state.userId, grantId);
      } catch (error) {
        if (error instanceof AppError)
          return { ...landing, grant: state.grantId, provider: 'microsoft', error: error.code };
        throw error;
      }
      return { ...landing, grant: state.grantId, provider: 'microsoft', active: 'true' };
    }

    const app = microsoftApp(this.config);
    if (!app || !query.code) throw new AppError('CONNECT_METHOD_OFF');
    const tokens = await exchangeCode(app, query.code, state.verifier);
    if (missingScopes(tokens.granted).length > 0) throw new AppError('MAILBOX_PERMISSIONS_MISSING');
    const { address, displayName } = await readSignedInProfile(tokens.accessToken);
    // A Microsoft account can be named after an address whose mail Microsoft never receives (example.com on Google):
    // sending would work, but replies and warm-up would land in a mailbox we never read.
    const host = await receivingHost(address);
    if (host === 'google')
      throw new AppError('MAILBOX_HOSTED_BY_GOOGLE', undefined, `mail for ${address} goes to Google`);
    if (host === 'other')
      throw new AppError('MAILBOX_HOSTED_ELSEWHERE', undefined, `mail for ${address} goes elsewhere`);

    if (state.mailboxId) {
      const expected = await this.mailboxes.addressFor(workspace, state.mailboxId);
      if (expected !== address) throw new AppError('MAILBOX_WRONG_ACCOUNT');
    }
    const mailbox = await this.mailboxes.connectMicrosoft({
      workspace,
      userId: state.userId,
      address,
      displayName,
      refreshToken: tokens.refreshToken,
    });
    // A seed only receives for warm-up, so it is marked a seed and ready at once.
    if (seed) await this.mailboxes.markAsSeed(workspace, mailbox.id);
    return { ...landing, connected: mailbox.id };
  }
}
