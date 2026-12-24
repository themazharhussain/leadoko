import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentWorkspace } from '../auth/request-context.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { WritingService } from './writing.service.js';
import { emailAskSchema, emailSuggestionReply, replyAskSchema, replySuggestionReply } from './writing-dto.js';

// docs/replies.md, Writing help. Owners and admins may ask; each press is a paid call, rate limited per
// workspace in the service. Nothing here sends an email: the customer reads the suggestion and decides.

@ApiTags('Writing')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('writing')
@UseGuards(WorkspaceGuard)
export class WritingController {
  constructor(private readonly writing: WritingService) {}

  @Post('email')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Write a first campaign email for the people described, in the chosen tone' })
  @ApiBody({ schema: apiSchema(emailAskSchema) })
  @ApiOkResponse({ schema: apiSchema(emailSuggestionReply) })
  @ApiErrors(400, 401, 403, 429, 502, 503)
  email(@CurrentWorkspace() workspace: ActiveWorkspace, @Body() body: unknown) {
    return this.writing.suggestEmail(workspace, parseBody(emailAskSchema, body));
  }

  @Post('reply')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Write an answer to a reply, from what the person said' })
  @ApiBody({ schema: apiSchema(replyAskSchema) })
  @ApiOkResponse({ schema: apiSchema(replySuggestionReply) })
  @ApiErrors(400, 401, 403, 404, 429, 502, 503)
  reply(@CurrentWorkspace() workspace: ActiveWorkspace, @Body() body: unknown) {
    const { replyId } = parseBody(replyAskSchema, body);
    return this.writing.suggestReply(workspace, replyId);
  }
}
