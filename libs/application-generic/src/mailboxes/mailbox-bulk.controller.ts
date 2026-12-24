import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentViewer, CurrentWorkspace, RequestId, type Viewer } from '../auth/request-context.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { idParam, parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { MAILBOX_STATUSES } from './mailbox.schema.js';
import { MAILBOX_BULK_ACTIONS, MailboxBulkService, type MailboxBulkTarget } from './mailbox-bulk.service.js';

const BULK_IDS_MAX = 100;

const action = z.enum(MAILBOX_BULK_ACTIONS);
const bulkBody = z.union([
  z.object({ action, ids: z.array(z.string()).min(1).max(BULK_IDS_MAX) }),
  z.object({
    action,
    filter: z.object({ status: z.enum(MAILBOX_STATUSES).optional(), search: z.string().trim().max(100).optional() }),
  }),
]);
const countReply = z.object({ count: z.number().meta({ description: 'Inboxes the action applied to' }) });

/** Owners and admins act on many inboxes at once, as they connect and disconnect them. */
@ApiTags('Mailboxes')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('mailboxes')
@UseGuards(WorkspaceGuard)
export class MailboxBulkController {
  constructor(private readonly bulk: MailboxBulkService) {}

  @Post('bulk')
  @RequireRole('owner', 'admin')
  @ApiOperation({ summary: 'Pause, start again or remove the ticked inboxes, or every inbox matching a filter' })
  @ApiBody({ schema: apiSchema(bulkBody) })
  @ApiOkResponse({ schema: apiSchema(countReply) })
  @ApiErrors(400, 401, 403, 404)
  apply(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown,
    @RequestId() requestId: string
  ) {
    const input = parseBody(bulkBody, body);
    const target: MailboxBulkTarget = 'ids' in input ? { ids: input.ids.map(idParam) } : { filter: input.filter };
    return this.bulk.apply(workspace, viewer.userId, input.action, target, requestId);
  }
}
