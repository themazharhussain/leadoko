import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageReply } from '../http/paging.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { RepliesService } from './replies.service.js';
import { ReplyAnswerService } from './reply-answer.service.js';
import { answerBodySchema, replyListQuery, replySummarySchema, replyViewSchema } from './reply-dto.js';

// docs/sending.md. Every member reads replies; owners and admins answer them or mark them handled. Every id is loaded
// with the caller's workspace.

@ApiTags('Replies')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('replies')
@UseGuards(WorkspaceGuard)
export class RepliesController {
  constructor(
    private readonly replies: RepliesService,
    private readonly answers: ReplyAnswerService
  ) {}

  @Get()
  @ApiOperation({ summary: 'Replies people wrote to campaign emails, newest first' })
  @ApiQueryFrom(replyListQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(replyViewSchema)) })
  @ApiErrors(400, 401)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    const { status, ...page } = parseBody(replyListQuery, query);
    return this.replies.list(workspace, status, page);
  }

  @Get('summary')
  @ApiOperation({ summary: 'The numbers across the top of Interested' })
  @ApiOkResponse({ schema: apiSchema(replySummarySchema) })
  @ApiErrors(401)
  summary(@CurrentWorkspace() workspace: ActiveWorkspace) {
    return this.replies.summary(workspace);
  }

  @Post(':id/handled')
  @RequireRole('owner', 'admin')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark a reply dealt with outside Leadoko' })
  @ApiErrors(401, 403, 404)
  async handled(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string
  ): Promise<void> {
    await this.replies.markHandled(workspace, viewer.userId, idParam(id), requestId);
  }

  @Post(':id/answer')
  @RequireRole('owner', 'admin')
  @HttpCode(204)
  @ApiOperation({ summary: 'Answer the person from the inbox their reply arrived in, in the same thread' })
  @ApiBody({ schema: apiSchema(answerBodySchema) })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  async answer(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ): Promise<void> {
    const { body: text } = parseBody(answerBodySchema, body);
    await this.answers.answer(workspace, viewer.userId, idParam(id), text, requestId);
  }
}
