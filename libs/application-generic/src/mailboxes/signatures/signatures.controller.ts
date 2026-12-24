import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../../auth/request-context.js';
import { ApiErrors, apiSchema } from '../../http/api-docs.js';
import { idParam, parseBody } from '../../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../../workspaces/workspaces.service.js';
import { MAILBOX_STATUSES } from '../mailbox.schema.js';
import { SignaturesService, type SignatureTarget } from './signatures.service.js';

// docs/signature.md. Anyone in the workspace can see a signature; owners and admins change it, as with connecting.

// Generous: the cleaned result is what must fit SIGNATURE_HTML_MAX, and pasted HTML shrinks when cleaned.
const RAW_HTML_MAX = 100_000;
const BULK_IDS_MAX = 100;

export const signatureBody = z.object({
  html: z.string().max(RAW_HTML_MAX).meta({ example: '<p>Best regards,</p><p>{{sender.fullName}}</p>' }),
  append: z.boolean().default(true).meta({ description: 'Add it under campaign emails' }),
});
const bulkBody = z.union([
  z.object({ html: z.string().max(RAW_HTML_MAX), ids: z.array(z.string()).min(1).max(BULK_IDS_MAX) }),
  z.object({
    html: z.string().max(RAW_HTML_MAX),
    filter: z.object({ status: z.enum(MAILBOX_STATUSES).optional(), search: z.string().trim().max(100).optional() }),
  }),
]);
export const signatureView = z.object({
  html: z.string(),
  text: z.string(),
  append: z.boolean(),
  source: z.enum(['default', 'manual', 'provider']),
  importedAt: z.string().optional(),
  canImport: z.boolean(),
});
export const importReply = z.object({ result: z.enum(['imported', 'empty']), signature: signatureView });

@ApiTags('Mailboxes')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('mailboxes')
@UseGuards(WorkspaceGuard)
export class SignaturesController {
  constructor(private readonly signatures: SignaturesService) {}

  @Put('signatures')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Save one signature to many inboxes; placeholders are filled in for each' })
  @ApiBody({ schema: apiSchema(bulkBody) })
  @ApiErrors(400, 401, 403)
  saveMany(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const input = parseBody(bulkBody, body);
    const target: SignatureTarget = 'ids' in input ? { ids: input.ids.map(idParam) } : { filter: input.filter };
    return this.signatures.saveMany(workspace, viewer.userId, target, input.html, requestId);
  }

  @Get(':id/signature')
  @ApiOperation({ summary: 'The signature campaign emails from this inbox carry' })
  @ApiOkResponse({ schema: apiSchema(signatureView) })
  @ApiErrors(401, 404)
  get(@CurrentWorkspace() workspace: ActiveWorkspace, @Param('id') id: string) {
    return this.signatures.get(workspace, idParam(id));
  }

  @Put(':id/signature')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Save the signature written in Leadoko; it is cleaned before it is stored' })
  @ApiBody({ schema: apiSchema(signatureBody) })
  @ApiOkResponse({ schema: apiSchema(signatureView) })
  @ApiErrors(400, 401, 403, 404)
  save(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    return this.signatures.save(workspace, viewer.userId, idParam(id), parseBody(signatureBody, body), requestId);
  }

  @Post(':id/signature/import')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Bring in the Gmail signature again (Google whole-company inboxes only)' })
  @ApiOkResponse({ schema: apiSchema(importReply) })
  @ApiErrors(400, 401, 403, 404, 502)
  importFromGmail(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @RequestId() requestId: string
  ) {
    return this.signatures.importFromGmail(workspace, viewer.userId, idParam(id), requestId);
  }
}
