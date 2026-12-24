import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import { AppError } from '../errors/error-codes.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageReply } from '../http/paging.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import {
  templateCreateBody,
  templateEmailInput,
  templateListQuery,
  templateRenameBody,
  templateView,
} from './template-dto.js';
import { TemplatesService } from './templates.service.js';

// docs/contacts.md, Saved emails. Anyone in the workspace reads them; owners and admins change them.

@ApiTags('Saved emails')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('templates')
@UseGuards(WorkspaceGuard)
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'The saved emails in this workspace, newest first' })
  @ApiQueryFrom(templateListQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(templateView)) })
  @ApiErrors(400, 401)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    const { search, ...page } = parseBody(templateListQuery, query);
    return this.templates.list(workspace, search, page);
  }

  @Post()
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Create a saved email; with no emails given it starts with one blank first email' })
  @ApiBody({ schema: apiSchema(templateCreateBody) })
  @ApiOkResponse({ schema: apiSchema(templateView) })
  @ApiErrors(400, 401, 403)
  create(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    return this.templates.create(workspace, viewer.userId, parseBody(templateCreateBody, body), requestId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One saved email with its emails, versions and the campaigns that use it' })
  @ApiOkResponse({ schema: apiSchema(templateView) })
  @ApiErrors(401, 404)
  get(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.templates.get(workspace, idParam(id));
  }

  @Patch(':id')
  @HttpCode(204)
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Rename a saved email' })
  @ApiBody({ schema: apiSchema(templateRenameBody) })
  @ApiErrors(400, 401, 403, 404)
  async rename(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Body() body: unknown) {
    await this.templates.rename(workspace, idParam(id), parseBody(templateRenameBody, body).name);
  }

  @Put(':id/emails/:emailId')
  @HttpCode(204)
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Save one email with all its versions; a new id adds a reminder at the end' })
  @ApiBody({ schema: apiSchema(templateEmailInput) })
  @ApiErrors(400, 401, 403, 404)
  async saveEmail(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @Param('id') id: string,
    @Param('emailId') emailId: string,
    @Body() body: unknown
  ) {
    await this.templates.saveEmail(workspace, idParam(id), emailIdParam(emailId), parseBody(templateEmailInput, body));
  }

  @Delete(':id/emails/:emailId')
  @HttpCode(204)
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Remove a reminder; the first email always stays' })
  @ApiErrors(400, 401, 403, 404)
  async removeEmail(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @Param('id') id: string,
    @Param('emailId') emailId: string
  ) {
    await this.templates.removeEmail(workspace, idParam(id), emailIdParam(emailId));
  }
}

// An email id that could never have been saved answers like one that does not exist.
function emailIdParam(value: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new AppError('NOT_FOUND');
  return value;
}
