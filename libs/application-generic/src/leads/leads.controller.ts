import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentWorkspace } from '../auth/request-context.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../http/api-docs.js';
import { pageQuerySchema, pageReply, searchParam } from '../http/paging.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { MAIL_PROVIDERS } from '../mailboxes/mail-provider.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { CSV_MAX_CHARS } from './csv-import.js';
import { LEAD_STATUSES, LEAD_STOP_REASONS } from './lead.schema.js';
import { LEAD_SOURCES, LEAD_VERIFICATIONS } from './lead-add-job.js';
import { LeadsService } from './leads.service.js';

// docs/campaigns.md, Leads. Anyone in the workspace sees a campaign's people; owners and admins add them.

const importBody = z.object({
  csv: z.string().min(1).max(CSV_MAX_CHARS).meta({ description: 'The file as text; a header row names the columns' }),
});
const importReply = z.object({
  added: z.number(),
  duplicate: z.number(),
  suppressed: z.number(),
  locked: z.number(),
  invalid: z.number(),
  total: z.number(),
});
const listQuery = pageQuerySchema.extend({ status: z.enum(LEAD_STATUSES).optional(), search: searchParam });
const leadView = z.object({
  id: z.string(),
  email: z.string(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  title: z.string().optional(),
  companyName: z.string().optional(),
  companyDomain: z.string(),
  mailProvider: z.enum(MAIL_PROVIDERS).optional(),
  verification: z.enum(LEAD_VERIFICATIONS),
  status: z.enum(LEAD_STATUSES),
  stopReason: z.enum(LEAD_STOP_REASONS).optional(),
  source: z.enum(LEAD_SOURCES),
  nextStep: z.number(),
  lastSentAt: z.string().optional(),
  nextDueAt: z.string().optional(),
  openedAt: z.string().optional(),
  createdAt: z.string(),
});

@ApiTags('Campaigns')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('campaigns/:id/leads')
@UseGuards(WorkspaceGuard)
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  @ApiOperation({ summary: 'The people in this campaign, newest first' })
  @ApiQueryFrom(listQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(leadView)) })
  @ApiErrors(400, 401, 404)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Query() query: unknown) {
    const { status, search, ...page } = parseBody(listQuery, query);
    return this.leads.list(workspace, idParam(id), { status, search }, page);
  }

  @Post('import')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Add people from a CSV; blocked, locked and repeated addresses are left out' })
  @ApiBody({ schema: apiSchema(importBody) })
  @ApiOkResponse({ schema: apiSchema(importReply) })
  @ApiErrors(400, 401, 403, 404)
  importCsv(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string, @Body() body: unknown) {
    return this.leads.importCsv(workspace, idParam(id), parseBody(importBody, body).csv);
  }
}
