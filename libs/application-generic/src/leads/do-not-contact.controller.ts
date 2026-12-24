import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { CurrentViewer, CurrentWorkspace, type Viewer } from '../auth/request-context.js';
import { AppError } from '../errors/error-codes.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageReply } from '../http/paging.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { VALKEY } from '../queues/valkey.module.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { DoNotContactService } from './do-not-contact.service.js';
import {
  doNotContactAddBody,
  doNotContactAddReply,
  doNotContactCheckQuery,
  doNotContactCheckView,
  doNotContactEntriesQuery,
  doNotContactEntryView,
  doNotContactListsQuery,
  doNotContactListView,
  doNotContactRenameBody,
} from './do-not-contact-dto.js';
import { DO_NOT_CONTACT_ADDS_PER_WINDOW, DO_NOT_CONTACT_WINDOW_SECONDS } from './limits.js';

// docs/contacts.md, Do not contact. Anyone in the workspace sees the lists; owners and admins change them.

@ApiTags('Do not contact')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('do-not-contact')
@UseGuards(WorkspaceGuard)
export class DoNotContactController {
  constructor(
    private readonly doNotContact: DoNotContactService,
    @Inject(VALKEY) private readonly valkey: Redis
  ) {}

  @Get('lists')
  @ApiOperation({ summary: 'The do not contact lists, newest first, each with its number of entries' })
  @ApiQueryFrom(doNotContactListsQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(doNotContactListView)) })
  @ApiErrors(400, 401)
  lists(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    const { search, ...page } = parseBody(doNotContactListsQuery, query);
    return this.doNotContact.listLists(workspace, search, page);
  }

  @Get('check')
  @ApiOperation({ summary: 'Whether a website or address is blocked, by what, and anything close to it' })
  @ApiQueryFrom(doNotContactCheckQuery)
  @ApiOkResponse({ schema: apiSchema(doNotContactCheckView) })
  @ApiErrors(400, 401)
  check(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    return this.doNotContact.check(workspace, parseBody(doNotContactCheckQuery, query).value);
  }

  @Post()
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Block websites or addresses, on a list or on "Added by hand"; takes effect at once' })
  @ApiBody({ schema: apiSchema(doNotContactAddBody) })
  @ApiOkResponse({ schema: apiSchema(doNotContactAddReply) })
  @ApiErrors(400, 401, 403, 404, 429)
  async add(@CurrentWorkspace() workspace: ActiveWorkspace, @CurrentViewer() viewer: Viewer, @Body() body: unknown) {
    const { values, listId } = parseBody(doNotContactAddBody, body);
    await this.limitAdds(workspace);
    return this.doNotContact.add(workspace, viewer.userId, values, listId ? idParam(listId) : undefined);
  }

  @Delete(':entryId')
  @HttpCode(204)
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Unblock one entry on a list; the person or business may be emailed again' })
  @ApiErrors(401, 403, 404)
  async removeEntry(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('entryId') entryId: string) {
    await this.doNotContact.removeEntry(workspace, idParam(entryId));
  }

  @Get('lists/:id')
  @ApiOperation({ summary: 'One list with its number of entries' })
  @ApiOkResponse({ schema: apiSchema(doNotContactListView) })
  @ApiErrors(401, 404)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.doNotContact.getList(workspace, idParam(id));
  }

  @Get('lists/:id/entries')
  @ApiOperation({ summary: 'The entries on a list, newest first' })
  @ApiQueryFrom(doNotContactEntriesQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(doNotContactEntryView)) })
  @ApiErrors(400, 401, 404)
  entries(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Query() query: unknown) {
    const { search, ...page } = parseBody(doNotContactEntriesQuery, query);
    return this.doNotContact.listEntries(workspace, idParam(id), search, page);
  }

  @Patch('lists/:id')
  @HttpCode(204)
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Rename a list' })
  @ApiBody({ schema: apiSchema(doNotContactRenameBody) })
  @ApiErrors(400, 401, 403, 404)
  async rename(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Body() body: unknown) {
    await this.doNotContact.renameList(workspace, idParam(id), parseBody(doNotContactRenameBody, body).name);
  }

  @Delete('lists/:id')
  @HttpCode(204)
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Delete a list and every entry on it; everyone on it may be emailed again' })
  @ApiErrors(401, 403, 404)
  async remove(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    await this.doNotContact.deleteList(workspace, idParam(id));
  }

  // A person blocks a few at a time; a loop blocks hundreds. The import route shares this window.
  async limitAdds(workspace: ActiveWorkspace): Promise<void> {
    const key = `do-not-contact:add:${String(workspace.id)}`;
    if (await isOverLimit(this.valkey, key, DO_NOT_CONTACT_ADDS_PER_WINDOW, DO_NOT_CONTACT_WINDOW_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
  }
}
