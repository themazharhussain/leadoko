import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { HEALTH_BANDS } from '../health/brakes.js';
import { HEALTH_REASONS } from '../health/health-event.schema.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageQuerySchema, pageReply, searchParam } from '../http/paging.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { ConnectLimiter } from './connect-limiter.js';
import { connectMethods, microsoftApp } from './connect-methods.js';
import { OAuthStateStore } from './grants/oauth-state.js';
import { PRESETS } from './imap/mail-servers.js';
import { customServer, otherPreset } from './imap/server-input.js';
import { ImportsService } from './imports/imports.service.js';
import { MAILBOX_STATUSES } from './mailbox.schema.js';
import { MailboxesService } from './mailboxes.service.js';
import { adminApprovalUrl, createPkce, signInUrl } from './microsoft/microsoft-signin.js';
import { detectMailHost } from './provider-detect.js';

const appPasswordBody = z.object({
  address: z.email().meta({ example: 'anna@acme.com' }),
  appPassword: z.string().meta({ example: 'abcd efgh ijkl mnop' }),
  displayName: z.string().optional().meta({ example: 'Anna Smith' }),
});
const reconnectBody = z.object({ appPassword: z.string() });
const serverBody = z.object({
  address: z.email().meta({ example: 'anna@acme.com' }),
  password: z.string().min(1).max(500),
  displayName: z.string().optional().meta({ example: 'Anna Smith' }),
  preset: otherPreset.optional().meta({ example: 'zoho_eu' }),
  server: customServer.optional(),
  smtpPassword: z.string().max(500).optional(),
});
const serverReconnectBody = z.object({
  password: z.string().min(1).max(500),
  smtpPassword: z.string().max(500).optional(),
});
const settingsQuery = z.object({ address: z.email() });
const microsoftStartBody = z.object({ mailboxId: z.string().optional() });
// An empty name removes it, so emails go out from the address alone.
export const renameBody = z.object({ displayName: z.string().trim().max(80) });
// A CSV file's text (docs/connect.md, Bulk import); 500 rows fit well within this.
const importBody = z.object({
  csv: z.string().max(500_000).meta({ example: 'email,password,name\nanna@acme.com,abcd efgh ijkl mnop,Anna Smith' }),
});
export const mailboxListQuery = pageQuerySchema.extend({
  search: searchParam.meta({ description: 'Part of the address, any case' }),
  status: z.enum(MAILBOX_STATUSES).optional(),
});
export const mailboxSummary = z.object({
  id: z.string(),
  address: z.string(),
  displayName: z.string().optional(),
  provider: z.enum(['google', 'microsoft', 'imap']),
  auth: z.enum(['app_password', 'oauth', 'delegation', 'password']),
  status: z.enum(MAILBOX_STATUSES),
  grantId: z.string().optional(),
  health: z
    .enum(HEALTH_BANDS)
    .optional()
    .meta({ description: 'How sending from this inbox is going: healthy, throttled, quarantined or blocked' }),
  healthReason: z
    .enum(HEALTH_REASONS)
    .nullable()
    .optional()
    .meta({ description: 'Why it was slowed or stopped; null when healthy' }),
  sentToday: z.number().optional().meta({ description: 'Campaign emails sent today' }),
  dailyLimit: z.number().optional().meta({ description: 'Campaign emails it may send today' }),
  sent7d: z.number().optional().meta({ description: 'Campaign emails sent over the last 7 days' }),
  bounces7d: z.number().optional().meta({ description: 'Emails that bounced over the last 7 days' }),
  replies7d: z.number().optional().meta({ description: 'Replies received over the last 7 days' }),
});
const urlReply = z.object({ url: z.string() });

@ApiTags('Mailboxes')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('mailboxes')
@UseGuards(WorkspaceGuard)
export class MailboxesController {
  constructor(
    private readonly mailboxes: MailboxesService,
    private readonly imports: ImportsService,
    private readonly states: OAuthStateStore,
    private readonly limiter: ConnectLimiter,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  @Get()
  @ApiOperation({ summary: 'Inboxes connected to this workspace, newest first, one page at a time' })
  @ApiQueryFrom(mailboxListQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(mailboxSummary)) })
  @ApiErrors(400, 401, 404)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    return this.mailboxes.list(workspace, parseBody(mailboxListQuery, query));
  }

  @Get('connect/methods')
  @ApiOperation({ summary: 'Which ways of connecting an inbox are switched on' })
  @ApiErrors(401)
  methods() {
    return connectMethods(this.config);
  }

  @Post('google/app-password')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Connect a Gmail or Google Workspace inbox with an app password (tested first)' })
  @ApiBody({ schema: apiSchema(appPasswordBody) })
  @ApiOkResponse({ schema: apiSchema(mailboxSummary) })
  @ApiErrors(400, 401, 403, 404, 429)
  async connectAppPassword(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string,
    @Req() request: FastifyRequest
  ) {
    await this.limiter.countConnect(workspace.id, request.ip);
    return this.mailboxes.connectAppPassword(workspace, viewer.userId, parseBody(appPasswordBody, body), requestId);
  }

  @Put(':id/app-password')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Reconnect an inbox with a new app password, keeping its history' })
  @ApiBody({ schema: apiSchema(reconnectBody) })
  @ApiOkResponse({ schema: apiSchema(mailboxSummary) })
  @ApiErrors(400, 401, 403, 404, 429)
  async reconnectAppPassword(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string,
    @Req() request: FastifyRequest
  ) {
    await this.limiter.countConnect(workspace.id, request.ip);
    const { appPassword } = parseBody(reconnectBody, body);
    return this.mailboxes.reconnectAppPassword(workspace, viewer.userId, idParam(id), appPassword, requestId);
  }

  @Get('server/settings')
  @ApiOperation({ summary: 'Who hosts an address and, for other providers we know, their server settings' })
  @ApiErrors(400, 401, 429)
  async serverSettings(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @Query('address') address: unknown,
    @Req() request: FastifyRequest
  ) {
    const parsed = parseBody(settingsQuery, { address });
    await this.limiter.countLookup(workspace.id, request.ip);
    const detected = await detectMailHost(parsed.address);
    return {
      provider: detected.provider,
      preset: detected.preset,
      settings: detected.preset ? PRESETS[detected.preset] : undefined,
    };
  }

  @Post('server')
  @RequireRole('owner', 'admin')
  @ApiOperation({
    summary: 'Connect any other inbox over IMAP and SMTP (Zoho, Namecheap, Yahoo, custom); tested first',
  })
  @ApiBody({ schema: apiSchema(serverBody) })
  @ApiOkResponse({ schema: apiSchema(mailboxSummary) })
  @ApiErrors(400, 401, 403, 404, 409, 502, 429)
  async connectServer(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string,
    @Req() request: FastifyRequest
  ) {
    await this.limiter.countConnect(workspace.id, request.ip);
    return this.mailboxes.connectServer(workspace, viewer.userId, parseBody(serverBody, body), requestId);
  }

  @Patch(':id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Change the name people see on emails from this inbox' })
  @ApiBody({ schema: apiSchema(renameBody) })
  @ApiOkResponse({ schema: apiSchema(mailboxSummary) })
  @ApiErrors(400, 401, 403, 404)
  rename(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const { displayName } = parseBody(renameBody, body);
    return this.mailboxes.rename(workspace, viewer.userId, idParam(id), displayName, requestId);
  }

  @Put(':id/password')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Reconnect an other-provider inbox with a new password, keeping its history' })
  @ApiBody({ schema: apiSchema(serverReconnectBody) })
  @ApiOkResponse({ schema: apiSchema(mailboxSummary) })
  @ApiErrors(400, 401, 403, 404, 502, 429)
  async reconnectServer(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string,
    @Req() request: FastifyRequest
  ) {
    await this.limiter.countConnect(workspace.id, request.ip);
    const input = parseBody(serverReconnectBody, body);
    return this.mailboxes.reconnectServer(workspace, viewer.userId, idParam(id), input, requestId);
  }

  @Post('microsoft/start')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Start "Sign in with Microsoft"; send the browser to the returned url' })
  @ApiBody({ schema: apiSchema(microsoftStartBody) })
  @ApiOkResponse({ schema: apiSchema(urlReply) })
  @ApiErrors(400, 401, 403, 404)
  async startMicrosoft(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown
  ) {
    const app = microsoftApp(this.config);
    if (!app) throw new AppError('CONNECT_METHOD_OFF');
    const { mailboxId } = parseBody(microsoftStartBody, body ?? {});
    // Reconnecting pins the address, so the person cannot sign in as someone else by mistake.
    const loginHint = mailboxId ? await this.mailboxes.addressFor(workspace, idParam(mailboxId)) : undefined;
    const { verifier, challenge } = createPkce();
    const state = await this.states.create({
      purpose: 'microsoft_signin',
      userId: viewer.userId,
      workspaceId: String(workspace.id),
      verifier,
      mailboxId,
    });
    return { url: signInUrl(app, state, challenge, loginHint) };
  }

  @Get('microsoft/admin-approval-link')
  @ApiOperation({ summary: 'The link to send a company admin when Microsoft says "Need admin approval"' })
  @ApiOkResponse({ schema: apiSchema(urlReply) })
  @ApiErrors(400, 401)
  adminApprovalLink() {
    const app = microsoftApp(this.config);
    if (!app) throw new AppError('CONNECT_METHOD_OFF');
    return { url: adminApprovalUrl(app, 'admin-approval') };
  }

  @Delete(':id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Disconnect an inbox: its login is deleted at once' })
  @ApiErrors(401, 403, 404)
  async disconnect(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    await this.mailboxes.disconnect(workspace, viewer.userId, idParam(id), requestId);
    reply.status(204);
  }

  @Post('imports/check')
  @RequireRole('owner', 'admin')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Check a CSV of inboxes before importing: how many are ready, and each problem row with why',
  })
  @ApiBody({ schema: apiSchema(importBody) })
  @ApiErrors(400, 401, 403)
  checkImport(@Body() body: unknown) {
    return this.imports.check(parseBody(importBody, body).csv);
  }

  @Post('imports')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Import the ready rows of a CSV of up to 500 inboxes; runs in the background' })
  @ApiBody({ schema: apiSchema(importBody) })
  @ApiErrors(400, 401, 403, 404, 429)
  async startImport(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string,
    @Req() request: FastifyRequest
  ) {
    await this.limiter.countImport(workspace.id, request.ip);
    return this.imports.start(workspace, viewer.userId, parseBody(importBody, body).csv, requestId);
  }

  @Get('imports/:id')
  @ApiOperation({ summary: 'Progress and per-row results of an import' })
  @ApiErrors(401, 404)
  getImport(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.imports.get(workspace, idParam(id));
  }
}

/** An id from the URL. A malformed one answers exactly like one that does not exist. */
