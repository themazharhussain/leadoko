import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import { AppError } from '../errors/error-codes.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageQuerySchema, pageReply } from '../http/paging.js';
import { idParam, idSchema, parseBody } from '../http/parse-body.js';
import { searchPlanSchema } from '../providers/ai/lead-prompts.js';
import { VALKEY } from '../queues/valkey.module.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { briefView, creditsView, pickView, runView, waitlistView } from './brief-views.js';
import { BriefsService } from './briefs.service.js';
import { PICK_STATUSES } from './pick.schema.js';
import { WAITLIST_STATUSES } from './waitlist.schema.js';

// Lead finding routes (outreach.md §2). Any member reads; owners and admins write. Creating or re-planning a brief
// asks Claude (a paid call), so those two routes are rate limited per workspace.

const BRIEF_TEXT_MAX = 2000;
const EDIT_NOTE_MAX = 500;
const IDS_MAX = 100;
// Planning costs money and takes seconds; nobody writes more briefs than this in an hour by hand.
const PLANS_PER_HOUR = 20;
const HOUR_SECONDS = 3600;

const newBriefBody = z.object({
  text: z
    .string()
    .trim()
    .min(10)
    .max(BRIEF_TEXT_MAX)
    .meta({ example: 'B Corps in Canada with 20 to 200 staff and field teams. Reach the operations or people lead.' }),
  campaignId: idSchema.meta({ description: 'The campaign new leads join' }),
  // Every brief runs automatically while review-first is off (libs/application-generic/src/briefs/limits.ts REVIEW_FIRST_ON), so no mode here.
  allowRisky: z.boolean().optional().meta({ description: 'Use catch-all addresses too' }),
});
const changeBriefBody = z
  .object({
    text: z.string().trim().min(10).max(BRIEF_TEXT_MAX).optional(),
    editNote: z.string().trim().min(1).max(EDIT_NOTE_MAX).optional().meta({ example: 'also include Scotland' }),
    plan: searchPlanSchema.optional(),
    campaignId: idSchema.optional(),
    allowRisky: z.boolean().optional(),
    status: z.enum(['on', 'paused']).optional(),
  })
  .refine((change) => Object.values(change).some((value) => value !== undefined), 'nothing to change');
const idsBody = z.object({ ids: z.array(idSchema).min(1).max(IDS_MAX) });
const countReply = z.object({ count: z.number() });
const briefsQuery = pageQuerySchema.extend({
  campaignId: idSchema.optional().meta({ description: 'Only the briefs feeding this campaign' }),
});
const waitlistQuery = pageQuerySchema.extend({ status: z.enum(WAITLIST_STATUSES).optional() });
const picksQuery = pageQuerySchema.extend({ status: z.enum(PICK_STATUSES).optional() });

@ApiTags('Lead finding')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller()
@UseGuards(WorkspaceGuard)
export class BriefsController {
  constructor(
    private readonly briefs: BriefsService,
    @Inject(VALKEY) private readonly valkey: Redis
  ) {}

  @Get('briefs')
  @ApiOperation({ summary: 'Your briefs, newest first' })
  @ApiQueryFrom(briefsQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(briefView)) })
  @ApiErrors(400, 401)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    const { campaignId, ...page } = parseBody(briefsQuery, query);
    return this.briefs.list(workspace, page, campaignId);
  }

  @Post('briefs')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Write a brief in plain words; Leadoko turns it into a search plan' })
  @ApiBody({ schema: apiSchema(newBriefBody) })
  @ApiOkResponse({ schema: apiSchema(briefView) })
  @ApiErrors(400, 401, 403, 404, 429, 503)
  async create(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const input = parseBody(newBriefBody, body);
    await this.limitPlanning(workspace);
    return this.briefs.create(workspace, viewer.userId, input, requestId);
  }

  @Get('briefs/:id')
  @ApiOperation({ summary: 'One brief with its plan and counts' })
  @ApiOkResponse({ schema: apiSchema(briefView) })
  @ApiErrors(401, 404)
  get(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.briefs.get(workspace, idParam(id));
  }

  @Patch('briefs/:id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Change a brief: its words or plan, the campaign, catch-all addresses, pause or resume' })
  @ApiBody({ schema: apiSchema(changeBriefBody) })
  @ApiOkResponse({ schema: apiSchema(briefView) })
  @ApiErrors(400, 401, 403, 404, 429, 503)
  async update(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const change = parseBody(changeBriefBody, body);
    if (change.text || change.editNote) await this.limitPlanning(workspace);
    return this.briefs.update(workspace, viewer.userId, idParam(id), change, requestId);
  }

  @Delete('briefs/:id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Delete a brief and its waiting list; people already handed to the campaign stay' })
  @ApiErrors(401, 403, 404)
  async remove(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string
  ) {
    await this.briefs.remove(workspace, viewer.userId, idParam(id), requestId);
    return { ok: true };
  }

  @Get('briefs/:id/waitlist')
  @ApiOperation({ summary: 'Companies found for this brief, best score first while waiting' })
  @ApiQueryFrom(waitlistQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(waitlistView)) })
  @ApiErrors(400, 401, 404)
  waitlist(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Query() query: unknown) {
    const { status, ...page } = parseBody(waitlistQuery, query);
    return this.briefs.listWaitlist(workspace, idParam(id), page, status);
  }

  @Get('briefs/:id/picks')
  @ApiOperation({ summary: 'People chosen for this brief; status=review is the tick list' })
  @ApiQueryFrom(picksQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(pickView)) })
  @ApiErrors(400, 401, 404)
  picks(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Query() query: unknown) {
    const { status, ...page } = parseBody(picksQuery, query);
    return this.briefs.listPicks(workspace, idParam(id), page, status);
  }

  @Post('briefs/:id/picks/approve')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Tick people waiting for review: they join the campaign now' })
  @ApiBody({ schema: apiSchema(idsBody) })
  @ApiOkResponse({ schema: apiSchema(countReply) })
  @ApiErrors(400, 401, 403, 404)
  approve(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const { ids } = parseBody(idsBody, body);
    return this.briefs.approvePicks(workspace, viewer.userId, idParam(id), ids, requestId);
  }

  @Post('briefs/:id/picks/dismiss')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Say no to people waiting for review' })
  @ApiBody({ schema: apiSchema(idsBody) })
  @ApiOkResponse({ schema: apiSchema(countReply) })
  @ApiErrors(400, 401, 403, 404)
  dismiss(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const { ids } = parseBody(idsBody, body);
    return this.briefs.dismissPicks(workspace, viewer.userId, idParam(id), ids, requestId);
  }

  @Get('briefs/:id/runs')
  @ApiOperation({ summary: 'What each morning found, and why it stopped' })
  @ApiQueryFrom(pageQuerySchema)
  @ApiOkResponse({ schema: apiSchema(pageReply(runView)) })
  @ApiErrors(400, 401, 404)
  runs(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Query() query: unknown) {
    return this.briefs.listRuns(workspace, idParam(id), parseBody(pageQuerySchema, query));
  }

  @Get('credits')
  @ApiOperation({ summary: 'Emails this month: every campaign email counts, the first and each follow-up' })
  @ApiOkResponse({ schema: apiSchema(creditsView) })
  @ApiErrors(401)
  credits(@CurrentWorkspace() workspace: ActiveWorkspace) {
    return this.briefs.creditsFor(workspace);
  }

  private async limitPlanning(workspace: ActiveWorkspace): Promise<void> {
    if (await isOverLimit(this.valkey, `briefs:plan:${workspace.id}`, PLANS_PER_HOUR, HOUR_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
  }
}
