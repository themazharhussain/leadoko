import { Body, Controller, Delete, Get, Header, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentViewer, RequestId, type Viewer } from '../auth/request-context.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { customServer, otherPreset } from '../mailboxes/imap/server-input.js';
import { AdminSeedZapmailService } from './admin-seed-zapmail.service.js';
import { AdminSeedsService } from './admin-seeds.service.js';
import { SuperAdminGuard } from './super-admin.guard.js';

// Seed accounts in the admin CRM (docs/admin.md): a super admin connects Leadoko's own Google seed inboxes through
// delegation. No password or browser sign-in; the mailboxes join the one Leadoko-owned seed workspace as seeds.

const DOMAIN = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/, 'Enter a domain like seeds.example.com.');

const availableBody = z.object({
  domain: DOMAIN,
  adminEmail: z.email().meta({ example: 'admin@seeds.example.com' }),
});
const availableReply = z.object({
  users: z.array(z.object({ address: z.string(), name: z.string() })),
});

const connectBody = z.object({
  domain: DOMAIN,
  adminEmail: z.email().meta({ example: 'admin@seeds.example.com' }),
  addresses: z.array(z.email()).min(1).max(50),
});
const connectReply = z.object({
  results: z.array(
    z.object({ address: z.string(), result: z.enum(['connected', 'failed']), reason: z.string().optional() })
  ),
});

const pausedBody = z.object({ paused: z.boolean() });
const okReply = z.object({ ok: z.literal(true) });

const appPasswordBody = z.object({
  address: z.email().meta({ example: 'anna@seeds.example.com' }),
  appPassword: z.string().meta({ example: 'abcd efgh ijkl mnop' }),
  displayName: z.string().optional().meta({ example: 'Anna Smith' }),
});
const serverBody = z.object({
  address: z.email().meta({ example: 'anna@seeds.example.com' }),
  password: z.string().min(1).max(500),
  displayName: z.string().optional(),
  preset: otherPreset.optional().meta({ example: 'zoho_eu' }),
  server: customServer.optional(),
  smtpPassword: z.string().max(500).optional(),
});
const oneResultReply = z.object({
  result: z.object({ address: z.string(), result: z.enum(['connected', 'failed']), reason: z.string().optional() }),
});
const urlReply = z.object({ url: z.string() });
const grantCreateBody = z.object({ domain: DOMAIN });
const grantSummaryReply = z.object({
  id: z.string(),
  provider: z.string(),
  domain: z.string(),
  status: z.string(),
  lastError: z.string().optional(),
});
const grantUsersReply = z.object({
  users: z.array(z.object({ address: z.string(), name: z.string(), connected: z.boolean() })),
});
const pickBody = z.object({ addresses: z.array(z.email()).min(1).max(50) });

const seedsReply = z.object({
  seeds: z.array(
    z.object({
      id: z.string(),
      address: z.string(),
      provider: z.string(),
      status: z.string(),
      domain: z.string(),
      // The Google Workspace admin mailbox of its domain, as Zapmail tags it.
      isAdmin: z.boolean(),
    })
  ),
  setup: z.object({ clientId: z.string().nullable(), scopes: z.string() }),
});

const zapmailDetailsReply = z.union([
  z.object({ found: z.literal(false) }),
  z.object({
    found: z.literal(true),
    firstName: z.string(),
    lastName: z.string(),
    username: z.string(),
    isAdmin: z.boolean(),
    hasPassword: z.boolean(),
    hasLoginCode: z.boolean(),
  }),
]);
const passwordReply = z.object({ password: z.string() });
const loginCodeReply = z.object({ code: z.string(), expiresInS: z.number() });

@ApiTags('Admin')
@ApiCookieAuth()
@Controller('admin/seeds')
@UseGuards(SuperAdminGuard)
export class AdminSeedsController {
  constructor(
    private readonly seeds: AdminSeedsService,
    private readonly zapmail: AdminSeedZapmailService
  ) {}

  @Get()
  @ApiOperation({ summary: 'Every seed inbox Leadoko owns, newest first (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(seedsReply) })
  @ApiErrors(401)
  async list() {
    const [seeds, admins] = await Promise.all([this.seeds.list(), this.zapmail.googleAdmins()]);
    return {
      seeds: seeds.map((seed) => ({ ...seed, isAdmin: seed.provider === 'google' && admins.has(seed.address) })),
      setup: this.seeds.setup(),
    };
  }

  @Get(':id/zapmail')
  @ApiOperation({ summary: 'A seed as Zapmail holds it: names, username, admin; never a secret (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(zapmailDetailsReply) })
  @ApiErrors(401, 404, 502)
  async zapmailDetails(@Param('id') id: string) {
    return this.zapmail.details(idParam(id));
  }

  // POST, not GET: a password is fetched only by a deliberate press, never by a prefetch or a cache.
  @Post(':id/zapmail/password')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A seed’s Zapmail password; each read is filed in the staff audit log (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(passwordReply) })
  @ApiErrors(401, 404, 502)
  async zapmailPassword(@CurrentViewer() viewer: Viewer, @Param('id') id: string, @RequestId() requestId: string) {
    return { password: await this.zapmail.password(idParam(id), viewer.userId, requestId) };
  }

  @Get(':id/zapmail/code')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'A seed’s current two-step sign-in code and the seconds it has left (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(loginCodeReply) })
  @ApiErrors(401, 404, 502)
  async zapmailCode(@Param('id') id: string) {
    return this.zapmail.loginCode(idParam(id));
  }

  @Post('available')
  @ApiOperation({ summary: 'Google mailboxes on a seed domain we could add, read through delegation (super_admin)' })
  @ApiBody({ schema: apiSchema(availableBody) })
  @ApiOkResponse({ schema: apiSchema(availableReply) })
  @ApiErrors(400, 401, 404)
  async available(@Body() body: unknown) {
    const { domain, adminEmail } = parseBody(availableBody, body);
    return { users: await this.seeds.available(domain, adminEmail) };
  }

  @Post('connect')
  @ApiOperation({ summary: 'Connect Google addresses as seed inboxes through delegation (super_admin)' })
  @ApiBody({ schema: apiSchema(connectBody) })
  @ApiOkResponse({ schema: apiSchema(connectReply) })
  @ApiErrors(400, 401, 404)
  async connect(@Body() body: unknown) {
    const { domain, adminEmail, addresses } = parseBody(connectBody, body);
    return { results: await this.seeds.connect(domain, adminEmail, addresses) };
  }

  @Put(':id/paused')
  @ApiOperation({ summary: 'Pause or resume one seed inbox; paused seeds are skipped by warm-up (super_admin)' })
  @ApiBody({ schema: apiSchema(pausedBody) })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(400, 401, 404)
  async setPaused(@Param('id') id: string, @Body() body: unknown) {
    const { paused } = parseBody(pausedBody, body);
    await this.seeds.setPaused(idParam(id), paused);
    return { ok: true as const };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Disconnect one seed inbox: its sign-in is deleted at once (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(401, 404)
  async disconnect(@CurrentViewer() viewer: Viewer, @Param('id') id: string, @RequestId() requestId: string) {
    await this.seeds.disconnect(idParam(id), viewer.userId, requestId);
    return { ok: true as const };
  }

  @Post('app-password')
  @ApiOperation({ summary: 'Connect one Google seed inbox with an app password, tested first (super_admin)' })
  @ApiBody({ schema: apiSchema(appPasswordBody) })
  @ApiOkResponse({ schema: apiSchema(oneResultReply) })
  @ApiErrors(400, 401, 404)
  async connectAppPassword(@CurrentViewer() viewer: Viewer, @Body() body: unknown) {
    const result = await this.seeds.connectAppPassword(viewer.userId, parseBody(appPasswordBody, body));
    return { result };
  }

  @Post('server')
  @ApiOperation({
    summary: 'Connect one seed inbox over IMAP/SMTP (Zoho, Namecheap, custom), tested first (super_admin)',
  })
  @ApiBody({ schema: apiSchema(serverBody) })
  @ApiOkResponse({ schema: apiSchema(oneResultReply) })
  @ApiErrors(400, 401, 404, 409, 502)
  async connectServer(@CurrentViewer() viewer: Viewer, @Body() body: unknown) {
    const result = await this.seeds.connectServer(viewer.userId, parseBody(serverBody, body));
    return { result };
  }

  @Post('microsoft/start')
  @ApiOperation({
    summary: 'Start "Sign in with Microsoft" for one seed inbox; send the browser to the url (super_admin)',
  })
  @ApiOkResponse({ schema: apiSchema(urlReply) })
  @ApiErrors(401, 404)
  async startMicrosoft(@CurrentViewer() viewer: Viewer) {
    return { url: await this.seeds.startMicrosoftSignIn(viewer.userId) };
  }

  @Post('grants')
  @ApiOperation({ summary: 'Start a Microsoft whole-company seed connection; returns the pending grant (super_admin)' })
  @ApiBody({ schema: apiSchema(grantCreateBody) })
  @ApiOkResponse({ schema: apiSchema(grantSummaryReply) })
  @ApiErrors(400, 401, 404)
  async createGrant(@CurrentViewer() viewer: Viewer, @Body() body: unknown, @RequestId() requestId: string) {
    const { domain } = parseBody(grantCreateBody, body);
    return this.seeds.createMicrosoftGrant(viewer.userId, domain, requestId);
  }

  @Post('grants/:id/microsoft-consent')
  @ApiOperation({ summary: 'Microsoft: the link a Global Administrator opens to sign in and approve (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(urlReply) })
  @ApiErrors(400, 401, 404)
  async microsoftConsent(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return { url: await this.seeds.startMicrosoftConsent(viewer.userId, idParam(id)) };
  }

  @Get('grants/:id/users')
  @ApiOperation({ summary: 'Staff on a seed grant domain, to pick inboxes from (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(grantUsersReply) })
  @ApiErrors(400, 401, 404)
  async grantUsers(@Param('id') id: string) {
    return { users: await this.seeds.grantUsers(idParam(id)) };
  }

  @Post('grants/:id/mailboxes')
  @ApiOperation({ summary: 'Connect picked inboxes through a seed grant; each becomes a seed (super_admin)' })
  @ApiBody({ schema: apiSchema(pickBody) })
  @ApiOkResponse({ schema: apiSchema(connectReply) })
  @ApiErrors(400, 401, 404)
  async connectGrantUsers(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const { addresses } = parseBody(pickBody, body);
    return { results: await this.seeds.connectGrantUsers(viewer.userId, idParam(id), addresses, requestId) };
  }
}
