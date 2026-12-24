import { Body, Controller, Get, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { PLATFORM_ROLES } from '../auth/platform-role.js';
import {
  CurrentSession,
  CurrentViewer,
  CurrentWorkspace,
  RequestId,
  type Viewer,
  type ViewerSession,
} from '../auth/request-context.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { parseBody } from '../http/parse-body.js';
import { cleanDisplayName } from '../text/display-name.js';
import { isWholeSplit } from '../warmup/plan/provider-split.js';
import { MEMBER_ROLES } from './member.schema.js';
import { type SupportSessionSummary, SupportSessionsService } from './support-sessions.service.js';
import { RequireRole, WorkspaceGuard } from './workspace.guard.js';
import {
  type ActiveWorkspace,
  type WorkspaceBusiness,
  type WorkspaceSummary,
  WorkspacesService,
} from './workspaces.service.js';

// A sentence or two about what they sell is plenty for the writing help; a page would drown the prompt.
const SELL_MAX = 1000;

const nameBody = z.object({ name: z.string().meta({ example: 'Acme Ltd' }) });
// At least one ready account's worth of sending; above 100,000 a day is a conversation, not a form.
const planBody = z.object({ perDay: z.number().int().min(40).max(100_000).meta({ example: 1000 }) });
const planReply = z.object({ perDay: z.number().nullable() });
const businessBody = z.object({
  name: z.string().meta({ example: 'Harbour Media' }),
  sell: z.string().trim().max(SELL_MAX).meta({ example: 'We help football clubs find sponsors.' }),
});

const share = z.number().min(0).max(1);
const providerSplitBody = z
  .object({
    google: share.meta({ example: 0.35 }),
    microsoft: share.meta({ example: 0.55 }),
    other: share.meta({ example: 0.1 }),
  })
  .refine(isWholeSplit, { message: 'The three shares must add up to 1' });

const workspaceSummary = z.object({
  id: z.string().meta({ example: '6ae0bd27000e2bc86823a95b' }),
  name: z.string().meta({ example: 'Acme Ltd' }),
  role: z.enum(MEMBER_ROLES),
  providerSplit: providerSplitBody
    .optional()
    .meta({ description: 'Share of warm-up seeds at each provider; absent means the default mix' }),
  paused: z.boolean().optional().meta({ description: 'Paused by Leadoko staff: nothing is sent' }),
});

const meReply = z.object({
  user: z.object({ userId: z.string(), email: z.string(), name: z.string(), role: z.enum(PLATFORM_ROLES) }),
  workspaces: z.array(workspaceSummary),
  supportSession: z
    .object({ workspaceId: z.string(), workspaceName: z.string(), expiresAt: z.string() })
    .nullable()
    .meta({ description: 'super_admin only: the workspace this sign-in has support access to' }),
});

type MeReply = {
  user: Viewer;
  workspaces: WorkspaceSummary[];
  supportSession: SupportSessionSummary | null;
};

@ApiTags('Workspaces')
@ApiCookieAuth()
@Controller()
export class WorkspacesController {
  constructor(
    private readonly workspaces: WorkspacesService,
    private readonly supportSessions: SupportSessionsService
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Who is signed in, and the workspaces they can switch between' })
  @ApiOkResponse({ schema: apiSchema(meReply) })
  @ApiErrors(401)
  async me(@CurrentViewer() viewer: Viewer, @CurrentSession() session: ViewerSession): Promise<MeReply> {
    const isStaff = viewer.role === 'super_admin';
    return {
      user: viewer,
      workspaces: await this.workspaces.listForUser(viewer.userId),
      supportSession: isStaff ? await this.supportSessions.describe(session.id) : null,
    };
  }

  @Post('workspaces')
  @ApiOperation({ summary: 'Create a workspace with the caller as its owner' })
  @ApiBody({ schema: apiSchema(nameBody) })
  @ApiOkResponse({ schema: apiSchema(workspaceSummary) })
  @ApiErrors(400, 401, 403)
  create(
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ): Promise<WorkspaceSummary> {
    const name = cleanDisplayName(parseBody(nameBody, body).name, 'workspace');
    return this.workspaces.createWithOwner(viewer.userId, name, requestId);
  }

  @Get('workspaces/current')
  @UseGuards(WorkspaceGuard)
  @ApiSecurity('workspace')
  @ApiOperation({ summary: 'The workspace chosen with x-workspace-id (or your only one)' })
  @ApiOkResponse({ schema: apiSchema(workspaceSummary) })
  @ApiErrors(400, 401, 404)
  current(@CurrentWorkspace() workspace: ActiveWorkspace): Promise<WorkspaceSummary> {
    return this.workspaces.describe(workspace);
  }

  @Patch('workspaces/current')
  @UseGuards(WorkspaceGuard)
  @RequireRole('owner', 'admin')
  @ApiSecurity('workspace')
  @ApiOperation({ summary: 'Rename the current workspace (owner or admin)' })
  @ApiBody({ schema: apiSchema(nameBody) })
  @ApiOkResponse({ schema: apiSchema(workspaceSummary) })
  @ApiErrors(400, 401, 403, 404)
  rename(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ): Promise<WorkspaceSummary> {
    const name = cleanDisplayName(parseBody(nameBody, body).name, 'workspace');
    return this.workspaces.rename(workspace, name, viewer.userId, requestId);
  }

  @Get('workspaces/current/sending-plan')
  @UseGuards(WorkspaceGuard)
  @ApiSecurity('workspace')
  @ApiOperation({ summary: 'The sending plan: how many emails a day this workspace aims to send, or null' })
  @ApiOkResponse({ schema: apiSchema(planReply) })
  @ApiErrors(401, 404)
  sendingPlan(@CurrentWorkspace() workspace: ActiveWorkspace): Promise<{ perDay: number | null }> {
    return this.workspaces.sendingPlan(workspace);
  }

  @Put('workspaces/current/sending-plan')
  @UseGuards(WorkspaceGuard)
  @RequireRole('owner', 'admin')
  @ApiSecurity('workspace')
  @ApiOperation({ summary: 'Save the sending plan: emails a day (owner or admin)' })
  @ApiBody({ schema: apiSchema(planBody) })
  @ApiOkResponse({ schema: apiSchema(planBody) })
  @ApiErrors(400, 401, 403, 404)
  saveSendingPlan(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ): Promise<{ perDay: number }> {
    return this.workspaces.saveSendingPlan(workspace, parseBody(planBody, body).perDay, viewer.userId, requestId);
  }

  @Get('workspaces/current/business')
  @UseGuards(WorkspaceGuard)
  @ApiSecurity('workspace')
  @ApiOperation({ summary: 'The business name and what it sells, used when Leadoko writes for the customer' })
  @ApiOkResponse({ schema: apiSchema(businessBody) })
  @ApiErrors(401, 404)
  business(@CurrentWorkspace() workspace: ActiveWorkspace): Promise<WorkspaceBusiness> {
    return this.workspaces.describeBusiness(workspace);
  }

  @Put('workspaces/current/business')
  @UseGuards(WorkspaceGuard)
  @RequireRole('owner', 'admin')
  @ApiSecurity('workspace')
  @ApiOperation({ summary: 'Save the business name and what it sells (owner or admin)' })
  @ApiBody({ schema: apiSchema(businessBody) })
  @ApiOkResponse({ schema: apiSchema(businessBody) })
  @ApiErrors(400, 401, 403, 404)
  saveBusiness(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ): Promise<WorkspaceBusiness> {
    const input = parseBody(businessBody, body);
    const business = { name: cleanDisplayName(input.name, 'workspace'), sell: input.sell };
    return this.workspaces.saveBusiness(workspace, business, viewer.userId, requestId);
  }

  @Put('workspaces/current/provider-split')
  @UseGuards(WorkspaceGuard)
  @RequireRole('owner', 'admin')
  @ApiSecurity('workspace')
  @ApiOperation({ summary: 'Set the share of warm-up seeds at Google, Microsoft and other providers (owner or admin)' })
  @ApiBody({ schema: apiSchema(providerSplitBody) })
  @ApiOkResponse({ schema: apiSchema(workspaceSummary) })
  @ApiErrors(400, 401, 403, 404)
  setProviderSplit(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ): Promise<WorkspaceSummary> {
    return this.workspaces.setProviderSplit(workspace, parseBody(providerSplitBody, body), viewer.userId, requestId);
  }
}
