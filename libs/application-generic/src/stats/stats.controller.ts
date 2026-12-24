import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { CurrentWorkspace } from '../auth/request-context.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { idSchema, parseBody } from '../http/parse-body.js';
import { DOMAIN_HEALTHS } from '../mailboxes/domains/domain-health.js';
import { mailboxSummary } from '../mailboxes/mailboxes.controller.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { INBOX_STATS_DAYS_DEFAULT, INBOX_STATS_DAYS_MAX, StatsService } from './stats.service.js';
import { inboxStatsCsv } from './stats-export.js';

const sentSplit = z.object({
  warmup: z.number().meta({ description: 'Warm-up emails to our seed inboxes' }),
  cold: z.number().meta({ description: 'Campaign emails to leads' }),
});
const overviewReply = z.object({
  today: sentSplit,
  thisWeek: sentSplit.meta({ description: 'Monday to today' }),
  thisMonth: sentSplit,
  periods: z.object({ today: z.string(), weekStart: z.string(), monthStart: z.string() }),
});

const inboxStatsQuery = z.object({
  days: z.coerce.number().int().min(1).max(INBOX_STATS_DAYS_MAX).default(INBOX_STATS_DAYS_DEFAULT),
  // One email account's numbers (its panel); another workspace's id finds nothing, like any unknown one.
  mailboxId: idSchema.optional(),
});
const inboxCounts = z.object({
  warmup: z.object({ sent: z.number(), received: z.number() }),
  cold: z.object({
    sent: z.number().meta({ description: 'First campaign emails to leads' }),
    followUps: z.number().meta({ description: 'Campaign follow-up emails' }),
    replies: z.number().meta({ description: 'Leads who replied (automatic replies never count)' }),
    bounces: z.number().meta({ description: 'Leads whose email bounced' }),
    optOuts: z.number().meta({ description: 'Leads who opted out' }),
  }),
});
export const inboxStatsReply = z.object({
  days: z.number(),
  items: z.array(mailboxSummary.extend(inboxCounts.shape)),
  totals: inboxCounts,
});

const alert = z.object({
  id: z.string(),
  level: z.enum(['red', 'amber', 'info']),
  title: z.string().meta({ example: 'Inbox paused: anna@acme.com, bounces too high' }),
  text: z.string(),
  nextStep: z.string().meta({ example: 'Check the addresses this inbox has been sending to.' }),
  mailboxId: z.string().optional(),
  domainId: z.string().optional(),
  at: z.string().optional(),
});
const alertsReply = z.object({
  items: z.array(alert),
  domainHealths: z.array(z.enum(DOMAIN_HEALTHS)).optional(),
});

/** The customer portal's numbers and alerts (docs/portal.md). Workspace-scoped, client inboxes only. */
@ApiTags('Stats')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller()
@UseGuards(WorkspaceGuard)
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('stats/overview')
  @ApiOperation({
    summary: "Emails sent today, this week and this month in the workspace's timezone, warm-up and cold",
  })
  @ApiOkResponse({ schema: apiSchema(overviewReply) })
  @ApiErrors(401, 404)
  overview(@CurrentWorkspace() workspace: ActiveWorkspace) {
    return this.stats.overview(workspace.id);
  }

  @Get('stats/inboxes')
  @ApiOperation({
    summary: 'Every inbox with its sent, follow-ups, received, replies, bounces and opt-outs over the last days',
  })
  @ApiQueryFrom(inboxStatsQuery)
  @ApiOkResponse({ schema: apiSchema(inboxStatsReply) })
  @ApiErrors(400, 401, 404)
  inboxes(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    const { days, mailboxId } = parseBody(inboxStatsQuery, query);
    return this.stats.inboxes(workspace.id, days, mailboxId);
  }

  @Get('stats/export.csv')
  @ApiOperation({ summary: 'The same per-inbox numbers as a CSV file to download' })
  @ApiQueryFrom(inboxStatsQuery)
  @ApiProduces('text/csv')
  @ApiErrors(400, 401, 404)
  async exportCsv(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<string> {
    const stats = await this.stats.inboxes(workspace.id, parseBody(inboxStatsQuery, query).days);
    reply.header('content-type', 'text/csv; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="leadoko-inboxes-${stats.days}-days.csv"`);
    return inboxStatsCsv(stats);
  }

  @Get('alerts')
  @ApiOperation({ summary: 'What needs a look, in plain words with a next step: stopped or slowed inboxes, records' })
  @ApiOkResponse({ schema: apiSchema(alertsReply) })
  @ApiErrors(401, 404)
  async alerts(@CurrentWorkspace() workspace: ActiveWorkspace) {
    return { items: await this.stats.alerts(workspace.id) };
  }
}
