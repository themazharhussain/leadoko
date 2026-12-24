import { Body, Controller, Delete, Get, Inject, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { CurrentViewer, CurrentWorkspace, type Viewer } from '../auth/request-context.js';
import { AppError } from '../errors/error-codes.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { VALKEY } from '../queues/valkey.module.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { ContactsService } from './contacts.service.js';
import { contactsCsv } from './contacts-csv.js';
import { contactsQuery, contactsReply, importBody, importReply } from './contacts-dto.js';
import { CONTACT_EXPORTS_PER_WINDOW, CONTACT_IMPORTS_PER_WINDOW, CONTACT_WINDOW_SECONDS } from './limits.js';

// docs/contacts.md. Anyone in the workspace sees contacts; owners and admins add them.

@ApiTags('Contacts')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('contacts')
@UseGuards(WorkspaceGuard)
export class ContactsController {
  constructor(
    private readonly contacts: ContactsService,
    @Inject(VALKEY) private readonly valkey: Redis
  ) {}

  @Get()
  @ApiOperation({ summary: 'Everyone across the campaigns, one row per address, newest first, with counts per state' })
  @ApiQueryFrom(contactsQuery)
  @ApiOkResponse({ schema: apiSchema(contactsReply) })
  @ApiErrors(400, 401)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    const { status, campaign, search, ...page } = parseBody(contactsQuery, query);
    return this.contacts.list(workspace, { status, campaign, search }, page);
  }

  @Delete(':id')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Remove someone not emailed yet from the contacts and every campaign (owner, admin)' })
  @ApiOkResponse({ schema: apiSchema(z.object({ ok: z.literal(true) })) })
  @ApiErrors(401, 403, 404, 409)
  async remove(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string
  ) {
    await this.contacts.remove(workspace, viewer.userId, idParam(id));
    return { ok: true as const };
  }

  @Post('import')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Add people to a campaign, or upload a do not contact list' })
  @ApiBody({ schema: apiSchema(importBody) })
  @ApiOkResponse({ schema: apiSchema(importReply) })
  @ApiErrors(400, 401, 403, 404, 429)
  async import(@CurrentWorkspace() workspace: ActiveWorkspace, @CurrentViewer() viewer: Viewer, @Body() body: unknown) {
    const input = parseBody(importBody, body);
    await this.limit(workspace, 'import', CONTACT_IMPORTS_PER_WINDOW);
    return this.contacts.import(workspace, viewer.userId, input);
  }

  @Get('export.csv')
  @ApiOperation({ summary: 'The same people, for the filter in force, as a CSV file to download' })
  @ApiQueryFrom(contactsQuery)
  @ApiProduces('text/csv')
  @ApiErrors(400, 401, 429)
  async exportCsv(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<string> {
    const { status, campaign, search } = parseBody(contactsQuery, query);
    await this.limit(workspace, 'export', CONTACT_EXPORTS_PER_WINDOW);
    const contacts = await this.contacts.export(workspace, { status, campaign, search });
    reply.header('content-type', 'text/csv; charset=utf-8');
    reply.header('content-disposition', 'attachment; filename="leadoko-contacts.csv"');
    return contactsCsv(contacts);
  }

  // An import walks every line and a download reads every lead, so neither is something to call in a loop.
  private async limit(workspace: ActiveWorkspace, what: 'import' | 'export', max: number): Promise<void> {
    const key = `contacts:${what}:${String(workspace.id)}`;
    if (await isOverLimit(this.valkey, key, max, CONTACT_WINDOW_SECONDS)) throw new AppError('RATE_LIMITED');
  }
}
