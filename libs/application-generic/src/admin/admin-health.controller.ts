import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { HEALTH_REASONS } from '../health/health-event.schema.js';
import { RECEIVING_PROVIDERS } from '../health/receiving-provider.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { idParam } from '../http/parse-body.js';
import { HEALTH_BANDS } from '../warmup/plan/brakes.js';
import { ALERT_KINDS } from './admin-alerts.js';
import { AdminAlertsService } from './admin-alerts.service.js';
import { adminMailboxRow } from './admin-inbox-schemas.js';
import { AdminInboxesService } from './admin-inboxes.service.js';
import { SeedLoadService } from './seed-load.service.js';
import { SuperAdminGuard } from './super-admin.guard.js';

const seriesPoint = z.object({
  day: z.string().meta({ example: '2026-11-03' }),
  warmupSent: z.number(),
  campaignSent: z.number(),
  inboxRate: z.number().nullable().meta({ description: '(inbox + tab) of everything sent that day, out of 1' }),
});
const mailboxDetail = adminMailboxRow.extend({
  warmup: z.object({
    day: z.number(),
    target: z.number().meta({ description: 'Warm-up emails planned a day' }),
    startedAt: z.string().optional(),
    mode: z.enum(['normal', 'recovery']),
    readyAt: z.string().optional(),
    health: z.enum(['normal', 'slow', 'paused']).optional(),
    healthReason: z.string().optional(),
  }),
  verdict: z
    .object({
      band: z.enum(HEALTH_BANDS),
      reason: z.enum(HEALTH_REASONS).optional(),
      coldFactor: z.number(),
      spamRate7d: z.number().optional(),
      bounceRate30d: z.number().optional(),
      heldUntil: z.string().optional(),
      checkedAt: z.string().optional(),
    })
    .optional()
    .meta({ description: "The brakes' stored verdict" }),
  series: z.array(seriesPoint).meta({ description: 'The last 30 days, oldest first' }),
});
const alertRow = z.object({
  kind: z.enum(ALERT_KINDS),
  at: z.string(),
  reason: z.string().meta({ description: 'Plain words, the same the customer was given' }),
  workspaceId: z.string(),
  workspaceName: z.string(),
  mailboxId: z.string().optional(),
  address: z.string().optional(),
  domainId: z.string().optional(),
  domain: z.string().optional(),
});
const alertsReply = z.object({
  items: z.array(alertRow),
  counts: z.record(z.enum(ALERT_KINDS), z.number()),
});
const seedLoadReply = z.object({
  windowDays: z.number(),
  buyMoreAbove: z.number().meta({ description: 'Average received per seed per day that calls for a new batch' }),
  providers: z.array(
    z.object({
      provider: z.enum(RECEIVING_PROVIDERS),
      seeds: z.number(),
      received: z.number(),
      averagePerSeedPerDay: z.number(),
      buyMore: z.boolean(),
    })
  ),
});

/** Platform staff views of inbox health across every customer (docs/admin.md). Read only. */
@ApiTags('Admin')
@ApiCookieAuth()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class AdminHealthController {
  constructor(
    private readonly inboxes: AdminInboxesService,
    private readonly alerts: AdminAlertsService,
    private readonly seedLoad: SeedLoadService
  ) {}

  @Get('mailboxes/:id')
  @ApiOperation({ summary: 'One inbox, seed or client, with its warm-up state and last 30 days (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(mailboxDetail) })
  @ApiErrors(401, 404)
  getMailbox(@Param('id') id: string) {
    return this.inboxes.get(idParam(id));
  }

  @Get('alerts')
  @ApiOperation({ summary: 'Held inboxes, reputation bounces and failing domains, newest first (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(alertsReply) })
  @ApiErrors(401, 404)
  listAlerts() {
    return this.alerts.list();
  }

  @Get('seed-load')
  @ApiOperation({ summary: 'Seeds per provider and what each receives a day, last 7 days (super_admin)' })
  @ApiOkResponse({ schema: apiSchema(seedLoadReply) })
  @ApiErrors(401, 404)
  getSeedLoad() {
    return this.seedLoad.load();
  }
}
