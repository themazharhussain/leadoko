import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentViewer, RequestId, type Viewer } from '../auth/request-context.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageQuerySchema, pageReply, searchParam } from '../http/paging.js';
import { idParam, idSchema, parseBody } from '../http/parse-body.js';
import { domainListQuery, domainSummary } from '../mailboxes/domains/domains.controller.js';
import { mailboxSummary, renameBody } from '../mailboxes/mailboxes.controller.js';
import { importReply, signatureBody, signatureView } from '../mailboxes/signatures/signatures.controller.js';
import { inboxStatsReply } from '../stats/stats.controller.js';
import { INBOX_STATS_DAYS_DEFAULT, INBOX_STATS_DAYS_MAX } from '../stats/stats.service.js';
import { cleanDisplayName } from '../text/display-name.js';
import { MEMBER_ROLES } from '../workspaces/member.schema.js';
import { AdminBillingService } from './admin-billing.service.js';
import { adminMailboxQuery, adminMailboxRow } from './admin-inbox-schemas.js';
import { AdminInboxesService } from './admin-inboxes.service.js';
import { AdminRecordsService } from './admin-records.service.js';
import { AdminWorkspacesService } from './admin-workspaces.service.js';
import { SuperAdminGuard } from './super-admin.guard.js';

const workspaceIdParam = idSchema.optional().meta({ description: 'Only this workspace' });
const inWorkspace = z.object({ workspaceId: z.string(), workspaceName: z.string() });

const workspaceListQuery = pageQuerySchema.extend({
  search: searchParam.meta({ description: 'Part of the workspace name, any case' }),
  status: z.enum(['trial', 'payment']).optional().meta({ description: 'On trial, or a payment Stripe is retrying' }),
});
const adminDomainQuery = domainListQuery.extend({ workspaceId: workspaceIdParam });
const auditQuery = pageQuerySchema.extend({
  workspaceId: workspaceIdParam,
  action: z.string().trim().max(100).optional().meta({
    description:
      'Action prefix, e.g. "mailbox", or "staff" for every staff action, or "billing" for plans and payments',
  }),
});

const overviewReply = z.object({
  workspaces: z.number(),
  mailboxes: z.object({ total: z.number(), needsAttention: z.number() }),
  domains: z.object({ total: z.number(), failing: z.number() }),
  signupsLast7Days: z.number(),
});
const workspaceRow = z.object({
  id: z.string(),
  name: z.string(),
  ownerEmail: z.string().nullable(),
  members: z.number(),
  mailboxes: z.number(),
  createdAt: z.string(),
  status: z.literal('paused').optional(),
  ownerName: z.string().nullable(),
  domain: z.string().nullable(),
  state: z.enum(['trial', 'trial_ended', 'active', 'payment_due', 'stopped', 'paused']),
  plan: z.string(),
  emailsThisMonth: z.number(),
  emailLimit: z.number(),
  interested: z.number().meta({ description: 'Replies to campaign emails nobody has dealt with yet' }),
});
const pauseBody = z.object({ reason: z.string().trim().min(3).max(300) });
const okReply = z.object({ ok: z.literal(true) });
const mailboxPausedBody = z.object({ paused: z.boolean() });
const mailboxStatsQuery = z.object({
  days: z.coerce.number().int().min(1).max(INBOX_STATS_DAYS_MAX).default(INBOX_STATS_DAYS_DEFAULT),
});
const workspaceDetail = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  members: z.array(
    z.object({
      userId: z.string(),
      email: z.string(),
      name: z.string(),
      role: z.enum(MEMBER_ROLES),
      lastSignInAt: z.string().nullable(),
    })
  ),
  mailboxes: z.number(),
  mailboxesNeedingHelp: z.number(),
  campaignsRunning: z.number(),
  domains: z.number(),
  domain: z.string().nullable(),
  state: z.enum(['trial', 'trial_ended', 'active', 'payment_due', 'stopped', 'paused']),
  pause: z.object({ at: z.string(), by: z.string(), reason: z.string() }).nullable(),
  owner: z.object({ name: z.string(), email: z.string(), lastSignInAt: z.string().nullable() }).nullable(),
  plan: z.object({ emailsPerMonth: z.number(), onTrial: z.boolean() }).nullable(),
  usage: z.object({ used: z.number(), allowance: z.number() }),
  billing: z
    .object({
      amountMinor: z.number(),
      currency: z.string(),
      renewsAt: z.string().nullable(),
      endsAt: z.string().nullable(),
      owing: z.boolean(),
      card: z.object({ brand: z.string(), last4: z.string(), expMonth: z.number(), expYear: z.number() }).nullable(),
      nextPlan: z.object({ emailsPerMonth: z.number(), amountMinor: z.number(), startsAt: z.string() }).nullable(),
    })
    .nullable()
    .meta({ description: 'What a paying customer pays, from our billing record; null on a trial' }),
  mailboxList: z.array(z.object({ id: z.string(), address: z.string(), status: z.string() })),
  campaigns: z.array(z.object({ id: z.string(), name: z.string(), status: z.string() })),
});
const invoicesQuery = z.object({ cursor: z.string().max(100).optional() });
const invoiceRow = z.object({
  id: z.string(),
  number: z.string(),
  date: z.string(),
  totalMinor: z.number(),
  taxMinor: z.number(),
  currency: z.string(),
  status: z.string(),
  pdfUrl: z.string().nullable(),
});
const auditRow = z.object({
  id: z.string(),
  at: z.string(),
  workspaceId: z.string(),
  workspaceName: z.string(),
  userId: z.string(),
  userEmail: z.string().nullable(),
  action: z.string().meta({ example: 'support.session.started' }),
  targetId: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

/** Platform staff views across every customer (docs/admin.md). Read only; changes go through a support session. */
@ApiTags('Admin')
@ApiCookieAuth()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class AdminController {
  constructor(
    private readonly workspaces: AdminWorkspacesService,
    private readonly inboxes: AdminInboxesService,
    private readonly records: AdminRecordsService,
    private readonly billing: AdminBillingService
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Headline counts across every workspace (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(overviewReply) })
  @ApiErrors(401, 404)
  overview() {
    return this.workspaces.overview();
  }

  @Get('workspaces')
  @ApiOperation({ summary: 'Every workspace, newest first (super_admin)' })
  @ApiQueryFrom(workspaceListQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(workspaceRow).extend({ counts: z.record(z.string(), z.number()) })) })
  @ApiErrors(400, 401, 404)
  listWorkspaces(@Query() query: unknown) {
    return this.workspaces.list(parseBody(workspaceListQuery, query));
  }

  @Get('workspaces/:id')
  @ApiOperation({ summary: 'One workspace with its members (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(workspaceDetail) })
  @ApiErrors(401, 404)
  getWorkspace(@Param('id') id: string) {
    return this.workspaces.get(idParam(id));
  }

  @Get('workspaces/:id/invoices')
  @ApiOperation({ summary: 'A customer’s invoices, read from Stripe with our key (super_admin)' })
  @ApiQueryFrom(invoicesQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(invoiceRow)) })
  @ApiErrors(400, 401, 404)
  workspaceInvoices(@Param('id') id: string, @Query() query: unknown) {
    return this.billing.invoices(idParam(id), parseBody(invoicesQuery, query).cursor);
  }

  @Post('workspaces/:id/pause')
  @ApiOperation({
    summary: 'Pause a customer: nothing is sent, warmed up or looked up until started again (super_admin)',
  })
  @ApiBody({ schema: apiSchema(pauseBody) })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(400, 401, 404, 409)
  async pauseWorkspace(@CurrentViewer() viewer: Viewer, @Param('id') id: string, @Body() body: unknown) {
    // The reason goes in the audit log and is read by other staff, so it is cleaned like any typed name.
    const reason = cleanDisplayName(parseBody(pauseBody, body).reason, 'reason');
    await this.workspaces.pause(idParam(id), reason, viewer);
    return { ok: true as const };
  }

  @Post('workspaces/:id/resume')
  @ApiOperation({ summary: 'Start a paused customer again (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(401, 404, 409)
  async resumeWorkspace(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.workspaces.resume(idParam(id), viewer);
    return { ok: true as const };
  }

  @Get('mailboxes')
  @ApiOperation({ summary: 'Every inbox, seeds and clients, across every workspace, newest first (super_admin)' })
  @ApiQueryFrom(adminMailboxQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(adminMailboxRow)) })
  @ApiErrors(400, 401, 404)
  listMailboxes(@Query() query: unknown) {
    return this.inboxes.list(parseBody(adminMailboxQuery, query));
  }

  @Put('mailboxes/:id/paused')
  @ApiOperation({
    summary: 'Pause or start one customer inbox; paused inboxes send nothing until started (super_admin)',
  })
  @ApiBody({ schema: apiSchema(mailboxPausedBody) })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(400, 401, 404)
  async setMailboxPaused(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const { paused } = parseBody(mailboxPausedBody, body);
    await this.inboxes.control(idParam(id), paused ? 'pause' : 'start', viewer.userId, requestId);
    return { ok: true as const };
  }

  @Delete('mailboxes/:id')
  @ApiOperation({ summary: 'Disconnect one customer inbox: its sign-in is deleted at once (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(401, 404)
  async removeMailbox(@CurrentViewer() viewer: Viewer, @Param('id') id: string, @RequestId() requestId: string) {
    await this.inboxes.control(idParam(id), 'remove', viewer.userId, requestId);
    return { ok: true as const };
  }

  @Get('mailboxes/:id/stats')
  @ApiOperation({
    summary: "One customer inbox's real numbers over the last days, as the customer sees them (super_admin)",
  })
  @ApiQueryFrom(mailboxStatsQuery)
  @ApiOkResponse({ schema: apiSchema(inboxStatsReply) })
  @ApiErrors(400, 401, 404)
  mailboxStats(@Param('id') id: string, @Query() query: unknown) {
    return this.inboxes.stats(idParam(id), parseBody(mailboxStatsQuery, query).days);
  }

  @Patch('mailboxes/:id')
  @ApiOperation({ summary: 'Change the name people see on emails from one customer inbox (super_admin)' })
  @ApiBody({ schema: apiSchema(renameBody) })
  @ApiOkResponse({ schema: apiSchema(mailboxSummary) })
  @ApiErrors(400, 401, 404)
  renameMailbox(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const { displayName } = parseBody(renameBody, body);
    return this.inboxes.rename(viewer.userId, idParam(id), displayName, requestId);
  }

  @Get('mailboxes/:id/signature')
  @ApiOperation({ summary: "One customer inbox's email signature (super_admin)" })
  @ApiOkResponse({ schema: apiSchema(signatureView) })
  @ApiErrors(401, 404)
  mailboxSignature(@Param('id') id: string) {
    return this.inboxes.signature(idParam(id));
  }

  @Put('mailboxes/:id/signature')
  @ApiOperation({ summary: "Change one customer inbox's email signature (super_admin)" })
  @ApiBody({ schema: apiSchema(signatureBody) })
  @ApiOkResponse({ schema: apiSchema(signatureView) })
  @ApiErrors(400, 401, 404)
  saveMailboxSignature(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    return this.inboxes.saveSignature(viewer.userId, idParam(id), parseBody(signatureBody, body), requestId);
  }

  @Post('mailboxes/:id/signature/import')
  @ApiOperation({ summary: "Bring in one customer inbox's Gmail signature (super_admin)" })
  @ApiOkResponse({ schema: apiSchema(importReply) })
  @ApiErrors(400, 401, 404)
  importMailboxSignature(@CurrentViewer() viewer: Viewer, @Param('id') id: string, @RequestId() requestId: string) {
    return this.inboxes.importSignature(viewer.userId, idParam(id), requestId);
  }

  @Get('domains')
  @ApiOperation({ summary: 'Sending domains across every workspace, newest first (super_admin)' })
  @ApiQueryFrom(adminDomainQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(domainSummary.extend(inWorkspace.shape))) })
  @ApiErrors(400, 401, 404)
  listDomains(@Query() query: unknown) {
    return this.records.listDomains(parseBody(adminDomainQuery, query));
  }

  @Get('audit-log')
  @ApiOperation({ summary: 'Audit entries across every workspace, newest first (super_admin)' })
  @ApiQueryFrom(auditQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(auditRow)) })
  @ApiErrors(400, 401, 404)
  listAudit(@Query() query: unknown) {
    return this.records.listAudit(parseBody(auditQuery, query));
  }
}
