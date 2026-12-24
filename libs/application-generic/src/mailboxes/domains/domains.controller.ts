import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentWorkspace } from '../../auth/request-context.js';
import { ApiErrors, ApiQueryFrom, apiSchema } from '../../http/api-docs.js';
import { pageQuerySchema, pageReply, searchParam } from '../../http/paging.js';
import { idParam, parseBody } from '../../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../../workspaces/workspaces.service.js';
import { DNS_STATES, DOMAIN_PROVIDERS } from './domain.schema.js';
import { DOMAIN_HEALTHS } from './domain-health.js';
import { DomainsService } from './domains.service.js';

export const domainListQuery = pageQuerySchema.extend({
  search: searchParam.meta({ description: 'Part of the domain name, any case' }),
  status: z.enum(DNS_STATES).optional().meta({ description: 'State of the SPF and DMARC records' }),
});
export const domainSummary = z.object({
  id: z.string(),
  name: z.string().meta({ example: 'acme.com' }),
  provider: z.enum(DOMAIN_PROVIDERS),
  dns: z.object({
    state: z.enum(DNS_STATES),
    spf: z.boolean(),
    dkim: z.boolean().meta({ description: 'false means "not confirmed", not "missing"' }),
    dmarc: z.boolean(),
    dmarcPolicy: z.string().optional().meta({ example: 'quarantine' }),
    problems: z.array(z.string()),
    checkedAt: z.string().optional(),
    failingSince: z.string().optional(),
  }),
  health: z.enum(DOMAIN_HEALTHS).meta({
    description:
      'green: SPF and DMARC pass, no recent reputation bounce; amber: DKIM not confirmed, not checked yet, or a ' +
      'reputation bounce; red: SPF or DMARC failing',
  }),
});

/** Sending domains of connected inboxes, with their SPF, DKIM and DMARC records (docs/sending.md). */
@ApiTags('Domains')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('domains')
@UseGuards(WorkspaceGuard)
export class DomainsController {
  constructor(private readonly domains: DomainsService) {}

  @Get()
  @ApiOperation({ summary: "This workspace's sending domains and their records, newest first, one page at a time" })
  @ApiQueryFrom(domainListQuery)
  @ApiOkResponse({ schema: apiSchema(pageReply(domainSummary)) })
  @ApiErrors(400, 401, 404)
  list(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    return this.domains.list(workspace, parseBody(domainListQuery, query));
  }

  @Post(':id/check')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Check the records again now (a result under a minute old is reused)' })
  @ApiOkResponse({ schema: apiSchema(domainSummary) })
  @ApiErrors(401, 403, 404)
  check(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.domains.checkNow(workspace, idParam(id));
  }
}
