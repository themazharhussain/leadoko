import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageReply } from '../http/paging.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { CampaignDraftService } from './campaign-draft.service.js';
import {
  campaignDraftAskSchema,
  campaignDraftReplySchema,
  campaignInputSchema,
  campaignListQuery,
  campaignPatchSchema,
  campaignViewSchema,
} from './campaign-dto.js';
import { CampaignsService } from './campaigns.service.js';

// docs/campaigns.md. Anyone in the workspace sees campaigns; owners and admins change them.

@ApiTags('Campaigns')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('campaigns')
@UseGuards(WorkspaceGuard)
export class CampaignsController {
  constructor(
    private readonly campaigns: CampaignsService,
    private readonly drafts: CampaignDraftService
  ) {}

  @Post('draft')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Turn what the customer said into a campaign draft; with `current`, change that draft' })
  @ApiBody({ schema: apiSchema(campaignDraftAskSchema) })
  @ApiOkResponse({ schema: apiSchema(campaignDraftReplySchema) })
  @ApiErrors(400, 401, 403, 429, 502, 503)
  draft(@CurrentWorkspace() workspace: ActiveWorkspace, @Body() body: unknown) {
    return this.drafts.draft(workspace, parseBody(campaignDraftAskSchema, body));
  }

  @Get()
  @ApiOperation({ summary: 'The campaigns in this workspace, newest first' })
  @ApiQueryFrom(campaignListQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(campaignViewSchema)) })
  @ApiErrors(400, 401)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    const { status, search, ...page } = parseBody(campaignListQuery, query);
    return this.campaigns.list(workspace, { status, search }, page);
  }

  @Post()
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Create a campaign as a draft' })
  @ApiBody({ schema: apiSchema(campaignInputSchema) })
  @ApiOkResponse({ schema: apiSchema(campaignViewSchema) })
  @ApiErrors(400, 401, 403, 404)
  create(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    return this.campaigns.create(workspace, viewer.userId, parseBody(campaignInputSchema, body), requestId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One campaign with its lead counts' })
  @ApiOkResponse({ schema: apiSchema(campaignViewSchema) })
  @ApiErrors(401, 404)
  get(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.campaigns.get(workspace, idParam(id));
  }

  @Patch(':id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Change the name, the email accounts, the emails or the send days and hours' })
  @ApiBody({ schema: apiSchema(campaignPatchSchema) })
  @ApiOkResponse({ schema: apiSchema(campaignViewSchema) })
  @ApiErrors(400, 401, 403, 404)
  update(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    return this.campaigns.update(
      workspace,
      viewer.userId,
      idParam(id),
      parseBody(campaignPatchSchema, body),
      requestId
    );
  }

  @Post(':id/start')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Start (or resume) sending' })
  @ApiOkResponse({ schema: apiSchema(campaignViewSchema) })
  @ApiErrors(400, 401, 403, 404)
  start(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string
  ) {
    return this.campaigns.setStatus(workspace, viewer.userId, idParam(id), 'active', requestId);
  }

  @Post(':id/pause')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Pause sending; emails already reserved for today are released' })
  @ApiOkResponse({ schema: apiSchema(campaignViewSchema) })
  @ApiErrors(401, 403, 404)
  pause(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string
  ) {
    return this.campaigns.setStatus(workspace, viewer.userId, idParam(id), 'paused', requestId);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Delete the campaign; sending stops at once' })
  @ApiErrors(401, 403, 404)
  async remove(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string
  ) {
    await this.campaigns.remove(workspace, viewer.userId, idParam(id), requestId);
  }
}
