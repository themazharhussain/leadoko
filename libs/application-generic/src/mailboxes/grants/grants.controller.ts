import { Body, Controller, Delete, Get, Inject, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../../auth/request-context.js';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../../http/api-docs.js';
import { pageQuerySchema, pageReply, searchParam } from '../../http/paging.js';
import { idParam, parseBody } from '../../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../../workspaces/workspaces.service.js';
import { ConnectLimiter } from '../connect-limiter.js';
import { googleSignIn, microsoftApp } from '../connect-methods.js';
import { adminSignInUrl, newNonce } from '../google/google-admin-signin.js';
import { MAX_IMPORT_ROWS } from '../imports/mailbox-import.schema.js';
import { orgAdminSignInUrl } from '../microsoft/microsoft-org-admin.js';
import { createPkce } from '../microsoft/microsoft-signin.js';
import { GrantsService } from './grants.service.js';
import { GRANT_PROVIDERS, GRANT_STATUSES } from './mailbox-grant.schema.js';
import { OAuthStateStore } from './oauth-state.js';

const createBody = z.object({
  provider: z.enum(GRANT_PROVIDERS),
  domain: z.string().meta({ example: 'acme.com' }),
  adminEmail: z.email().optional().meta({ description: 'Google only: a super admin on the domain' }),
});
const grantListQuery = pageQuerySchema.extend({
  search: searchParam.meta({ description: 'Part of the domain name, any case' }),
  status: z.enum(GRANT_STATUSES).optional(),
});
const grantSummary = z.object({
  id: z.string(),
  provider: z.enum(GRANT_PROVIDERS),
  domain: z.string().meta({ example: 'acme.com' }),
  adminEmail: z.string().optional(),
  status: z.enum(GRANT_STATUSES),
  lastError: z.string().optional(),
  lastCheckedAt: z.string().optional(),
  adminSignedIn: z
    .boolean()
    .meta({ description: 'Google: the admin signed in with Google, so no DNS record is needed' }),
  dnsRecord: z.object({ type: z.literal('TXT'), name: z.string(), value: z.string() }),
});
const googleSignInBody = z.object({
  grantId: z
    .string()
    .optional()
    .meta({ description: 'Signing in again for this connection: the admin must be on its domain' }),
});
const pickBody = z.object({ addresses: z.array(z.email()).min(1).max(MAX_IMPORT_ROWS) });

/** Whole-company connects for Google Workspace and Microsoft 365 (docs/connect.md). */
@ApiTags('Company connections')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('mailbox-grants')
@UseGuards(WorkspaceGuard)
@RequireRole('owner', 'admin')
export class GrantsController {
  constructor(
    private readonly grants: GrantsService,
    private readonly states: OAuthStateStore,
    private readonly limiter: ConnectLimiter,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  @Get()
  @ApiOperation({ summary: 'Company connections of this workspace, newest first, one page at a time' })
  @ApiQueryFrom(grantListQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(grantSummary)) })
  @ApiErrors(400, 401, 403, 404)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    return this.grants.list(workspace, parseBody(grantListQuery, query));
  }

  @Post()
  @ApiOperation({ summary: 'Start a company connection; returns the DNS record that proves the domain' })
  @ApiBody({ schema: apiSchema(createBody) })
  @ApiErrors(400, 401, 403, 404)
  create(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    return this.grants.create(workspace, viewer.userId, parseBody(createBody, body), requestId);
  }

  @Post('google-sign-in')
  @ApiOperation({
    summary: 'Google: "Sign in with Google" as a super admin; their domain is connected, no DNS record needed',
  })
  @ApiBody({ schema: apiSchema(googleSignInBody) })
  @ApiErrors(400, 401, 403, 404)
  async googleSignIn(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown
  ) {
    const app = googleSignIn(this.config);
    if (!app) throw new AppError('CONNECT_METHOD_OFF');
    const { grantId } = parseBody(googleSignInBody, body ?? {});
    const domain = grantId ? (await this.grants.get(workspace, idParam(grantId))).domain : undefined;
    const nonce = newNonce();
    const state = await this.states.create({
      purpose: 'google_admin',
      userId: viewer.userId,
      workspaceId: String(workspace.id),
      nonce,
      ...(domain ? { domain } : {}),
    });
    return { url: adminSignInUrl(app, state, nonce, domain) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'One company connection, with its status and DNS record' })
  @ApiErrors(401, 403, 404)
  get(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.grants.get(workspace, idParam(id));
  }

  @Post(':id/microsoft-consent')
  @ApiOperation({
    summary: 'Microsoft: the link a Global Administrator opens to sign in and then approve; returns to our callback',
  })
  @ApiErrors(400, 401, 403, 404)
  async microsoftConsent(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string
  ) {
    const app = microsoftApp(this.config);
    if (!app) throw new AppError('CONNECT_METHOD_OFF');
    const grant = await this.grants.get(workspace, idParam(id));
    if (grant.provider !== 'microsoft') throw new AppError('NOT_FOUND');
    const pkce = createPkce();
    const state = await this.states.create({
      purpose: 'microsoft_org_admin',
      userId: viewer.userId,
      workspaceId: String(workspace.id),
      grantId: grant.id,
      verifier: pkce.verifier,
    });
    return { url: orgAdminSignInUrl(app, state, pkce.challenge) };
  }

  @Post(':id/check')
  @ApiOperation({
    summary:
      'Check the proof (admin sign-in or DNS record) and the admin approval; activates the connection when both pass',
  })
  @ApiErrors(400, 401, 403, 404, 429)
  async check(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string,
    @Req() request: FastifyRequest
  ) {
    await this.limiter.countLookup(workspace.id, request.ip);
    return this.grants.check(workspace, viewer.userId, idParam(id), requestId);
  }

  @Get(':id/users')
  @ApiOperation({ summary: 'Staff on the domain, to pick inboxes from' })
  @ApiErrors(400, 401, 403, 404, 429)
  async users(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Req() request: FastifyRequest) {
    await this.limiter.countLookup(workspace.id, request.ip);
    return this.grants.listUsers(workspace, idParam(id));
  }

  @Post(':id/mailboxes')
  @ApiOperation({ summary: 'Connect picked staff inboxes (up to 50); each is tested' })
  @ApiBody({ schema: apiSchema(pickBody) })
  @ApiErrors(400, 401, 403, 404, 429)
  async connect(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string,
    @Req() request: FastifyRequest
  ) {
    await this.limiter.countConnect(workspace.id, request.ip);
    const { addresses } = parseBody(pickBody, body);
    return this.grants.connectUsers(workspace, viewer.userId, idParam(id), addresses, requestId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove a company connection and every inbox connected through it' })
  @ApiErrors(401, 403, 404)
  async remove(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    await this.grants.remove(workspace, viewer.userId, idParam(id), requestId);
    reply.status(204);
  }
}
