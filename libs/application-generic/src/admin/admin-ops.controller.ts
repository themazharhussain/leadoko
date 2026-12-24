import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentViewer, RequestId, type Viewer } from '../auth/request-context.js';
import { CAMPAIGN_STATUSES } from '../campaigns/campaign.schema.js';
import { leadCountsSchema } from '../campaigns/campaign-dto.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageQuerySchema, pageReply, searchParam } from '../http/paging.js';
import { idParam, idSchema, parseBody } from '../http/parse-body.js';
import { QUEUES } from '../queues/queue-names.js';
import { AuditService } from '../workspaces/audit.service.js';
import { AdminCampaignsService } from './admin-campaigns.service.js';
import { type AdminControl, isControlKey, listControls } from './admin-controls.js';
import { AdminCreditsService } from './admin-credits.service.js';
import { AdminJobsService } from './admin-jobs.service.js';
import { SuperAdminGuard } from './super-admin.guard.js';

const queueName = z.enum(Object.values(QUEUES));

const campaignQuery = pageQuerySchema.extend({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  search: searchParam.meta({ description: 'Part of the campaign name, any case' }),
  workspaceId: idSchema.optional().meta({ description: 'Only this workspace' }),
});
const campaignRow = z.object({
  id: z.string(),
  workspaceId: z.string(),
  workspaceName: z.string(),
  name: z.string(),
  status: z.enum(CAMPAIGN_STATUSES),
  counts: leadCountsSchema,
  sent: z.number(),
  sentToday: z.number(),
  bounceRate: z.number().meta({ description: 'Bounced people out of everyone emailed, in percent' }),
  createdAt: z.string(),
});
const campaignStatusBody = z.object({
  status: z.enum(['active', 'paused']).meta({ description: 'active starts or resumes sending; paused stops it' }),
});
const okReply = z.object({ ok: z.literal(true) });
const queueStats = z.object({
  name: queueName,
  waiting: z.number(),
  active: z.number(),
  delayed: z.number(),
  completed: z.number(),
  failed: z.number(),
});
const failureGroup = z.object({
  reason: z.string(),
  queue: queueName,
  count: z.number(),
  firstSeen: z.string(),
  lastSeen: z.string(),
  sample: z.string().meta({ description: 'The name of one job in the group' }),
});
const jobsReply = z.object({ queues: z.array(queueStats), failures: z.array(failureGroup) });
const retryReply = z.object({ queue: queueName, retried: z.number() });
const controlRow = z.object({ key: z.string(), title: z.string(), what: z.string(), on: z.boolean() });
const controlBody = z.object({ on: z.boolean(), reason: z.string().trim().max(300).optional() });

const creditsReply = z.object({
  monthStart: z.string(),
  providers: z.array(
    z.object({
      provider: z.enum(['hunter', 'millionverifier', 'claude']),
      paidCalls: z.number(),
      cachedCalls: z.number(),
      costMicroUsd: z.number(),
      balance: z
        .object({
          left: z.number(),
          total: z.number().nullable(),
          used: z.number().nullable(),
          resetsAt: z.string().nullable(),
          plan: z.string().nullable(),
        })
        .nullable(),
      balanceMissing: z.enum(['not_set_up', 'unavailable', 'not_offered']).nullable(),
    })
  ),
});

/** Campaigns, queues, the emergency switches and provider credits, for staff (docs/admin.md, Operations). */
@ApiTags('Admin')
@ApiCookieAuth()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class AdminOpsController {
  constructor(
    private readonly campaigns: AdminCampaignsService,
    private readonly jobs: AdminJobsService,
    private readonly creditsService: AdminCreditsService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  @Get('campaigns')
  @ApiOperation({ summary: 'Every campaign across every workspace, newest first (super_admin)' })
  @ApiQueryFrom(campaignQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(campaignRow)) })
  @ApiErrors(400, 401, 404)
  listCampaigns(@Query() query: unknown) {
    return this.campaigns.list(parseBody(campaignQuery, query));
  }

  @Patch('campaigns/:id')
  @ApiOperation({
    summary: 'Pause or resume any workspace’s campaign; runs as the customer and is audited there (super_admin)',
  })
  @ApiBody({ schema: apiSchema(campaignStatusBody) })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(400, 401, 404, 409)
  async setCampaignStatus(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const { status } = parseBody(campaignStatusBody, body);
    await this.campaigns.setStatus(idParam(id), status, viewer.userId, requestId);
    return { ok: true as const };
  }

  @Delete('campaigns/:id')
  @ApiOperation({
    summary:
      'Delete any workspace’s campaign; sending stops at once, runs as the customer and is audited (super_admin)',
  })
  @ApiOkResponse({ schema: apiSchema(okReply) })
  @ApiErrors(401, 404)
  async removeCampaign(@CurrentViewer() viewer: Viewer, @Param('id') id: string, @RequestId() requestId: string) {
    await this.campaigns.remove(idParam(id), viewer.userId, requestId);
    return { ok: true as const };
  }

  @Get('jobs')
  @ApiOperation({ summary: 'Every queue with its depth, and failed jobs grouped by reason (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(jobsReply) })
  @ApiErrors(401, 404)
  getJobs() {
    return this.jobs.describe();
  }

  @Post('jobs/:queue/retry-failed')
  @ApiOperation({ summary: 'Queue every failed job in one queue again (super_admin, audited)' })
  @ApiOkResponse({ schema: apiSchema(retryReply) })
  @ApiErrors(401, 404)
  async retryFailed(@CurrentViewer() viewer: Viewer, @Param('queue') queue: string, @RequestId() requestId: string) {
    const result = await this.jobs.retryFailed(queue);
    await this.recordPlatformAction(viewer, 'admin.jobs.retried', result.queue, result, requestId);
    return result;
  }

  @Get('credits')
  @ApiOperation({
    summary: 'Each paid provider: balance left (read live) and this month’s use from our ledger (super_admin)',
  })
  @ApiOkResponse({ schema: apiSchema(creditsReply) })
  @ApiErrors(401, 404)
  credits() {
    return this.creditsService.credits();
  }

  @Get('controls')
  @ApiOperation({ summary: 'The emergency switches as the engine booted with them (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(z.array(controlRow)) })
  @ApiErrors(401, 404)
  listControls(): AdminControl[] {
    return listControls(this.config);
  }

  @Put('controls/:key')
  @ApiOperation({ summary: 'Switches live in the server settings, so this always explains where to change one' })
  @ApiBody({ schema: apiSchema(controlBody) })
  @ApiErrors(400, 401, 404)
  setControl(@Param('key') key: string, @Body() body: unknown): never {
    parseBody(controlBody, body);
    if (!isControlKey(key)) throw new AppError('NOT_FOUND');
    throw new AppError('CONTROL_READ_ONLY');
  }

  // A platform-wide action belongs to no customer workspace, so it is filed as a staff entry.
  private async recordPlatformAction(
    viewer: Viewer,
    action: string,
    targetId: string,
    details: Record<string, unknown>,
    requestId: string
  ): Promise<void> {
    await this.audit.recordStaff({
      userId: viewer.userId,
      action,
      targetId,
      details,
      requestId,
    });
  }
}
