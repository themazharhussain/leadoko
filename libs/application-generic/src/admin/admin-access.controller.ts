import { Body, Controller, Delete, Param, Post, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import { CurrentSession, CurrentViewer, RequestId, type Viewer, type ViewerSession } from '../auth/request-context.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { cleanDisplayName } from '../text/display-name.js';
import { SupportSessionsService } from '../workspaces/support-sessions.service.js';
import { SuperAdminGuard } from './super-admin.guard.js';

// The reason is optional: staff open a workspace with one click. Every visit and change is audited either way.
const supportBody = z.object({
  reason: z.string().trim().max(300).optional().meta({ example: 'Customer asked why their inbox stopped sending' }),
});
const supportReply = z.object({ workspaceId: z.string(), workspaceName: z.string(), expiresAt: z.string() });

/** Support access to a customer workspace (docs/security.md). */
@ApiTags('Admin')
@ApiCookieAuth()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class AdminAccessController {
  constructor(private readonly supportSessions: SupportSessionsService) {}

  @Post('workspaces/:id/support-session')
  @ApiOperation({ summary: 'Open support access to a workspace for 1 hour (audited); a reason is optional' })
  @ApiBody({ schema: apiSchema(supportBody) })
  @ApiOkResponse({ schema: apiSchema(supportReply) })
  @ApiErrors(400, 401, 404)
  startSupport(
    @CurrentViewer() viewer: Viewer,
    @CurrentSession() session: ViewerSession,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const typed = parseBody(supportBody, body ?? {}).reason;
    const reason = typed ? cleanDisplayName(typed, 'reason') : undefined;
    const staff = { userId: viewer.userId, sessionId: session.id };
    return this.supportSessions.start(staff, idParam(id), reason, requestId);
  }

  @Delete('support-session')
  @ApiOperation({ summary: 'End support access now (audited); fine to call when none is open' })
  @ApiErrors(401, 404)
  async endSupport(
    @CurrentViewer() viewer: Viewer,
    @CurrentSession() session: ViewerSession,
    @RequestId() requestId: string,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    await this.supportSessions.end({ userId: viewer.userId, sessionId: session.id }, requestId);
    reply.status(204);
  }
}
