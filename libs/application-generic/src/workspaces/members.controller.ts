import { Body, Controller, Delete, Get, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { MEMBER_ROLES } from './member.schema.js';
import { MembersService } from './members.service.js';
import { RequireRole, WorkspaceGuard } from './workspace.guard.js';
import type { ActiveWorkspace } from './workspaces.service.js';

// Owners are made by creating a workspace or by an owner's "Make owner", never by invite.
const inviteBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).meta({ example: 'ben@acme.com' }),
  role: z.enum(['admin', 'member']).meta({ description: 'admin changes inboxes and campaigns; member reads' }),
});

const teamRow = z.object({
  id: z.string(),
  userId: z.string().optional().meta({ description: 'Absent while the person is only invited' }),
  name: z.string(),
  email: z.string(),
  role: z.enum(MEMBER_ROLES),
  status: z.enum(['active', 'invited']),
});

/** The people in the current workspace (docs/portal.md, Team). */
@ApiTags('Workspaces')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('workspaces/current')
@UseGuards(WorkspaceGuard)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get('members')
  @ApiOperation({ summary: 'Everyone in this workspace: members by role, then people invited but not yet signed in' })
  @ApiOkResponse({ schema: apiSchema(z.array(teamRow)) })
  @ApiErrors(401, 404)
  list(@CurrentWorkspace() workspace: ActiveWorkspace) {
    return this.members.list(workspace);
  }

  @Post('members')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Add someone by email (owner or admin); they get a sign-in link. At most 20 an hour' })
  @ApiBody({ schema: apiSchema(inviteBody) })
  @ApiOkResponse({ schema: apiSchema(teamRow) })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  invite(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @RequestId() requestId: string
  ) {
    const input = parseBody(inviteBody, body);
    return this.members.invite(workspace, viewer, input, fromNodeHeaders(request.headers), requestId);
  }

  @Post('members/:id/owner')
  @RequireRole('owner')
  @ApiOperation({ summary: 'Make a member an owner too (owners only). Ownership is never given by invite' })
  @ApiOkResponse({ schema: apiSchema(teamRow) })
  @ApiErrors(401, 403, 404)
  makeOwner(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string
  ) {
    return this.members.makeOwner(workspace, viewer.userId, idParam(id), requestId);
  }

  @Delete('members/:id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Remove a member (owner or admin). Only an owner removes an owner, never the last one' })
  @ApiErrors(400, 401, 403, 404)
  async remove(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    await this.members.remove(workspace, viewer.userId, idParam(id), requestId);
    reply.status(204);
  }

  @Delete('invites/:id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Withdraw an invite that has not been accepted yet (owner or admin)' })
  @ApiErrors(401, 403, 404)
  async removeInvite(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    await this.members.removeInvite(workspace, viewer.userId, idParam(id), requestId);
    reply.status(204);
  }
}
