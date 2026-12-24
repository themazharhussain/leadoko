import { z } from 'zod';
import { searchParam } from '../http/paging.js';
import { idSchema } from '../http/parse-body.js';
import { mailboxListQuery, mailboxSummary } from '../mailboxes/mailboxes.controller.js';
import { ADMIN_MAILBOX_STATUSES } from './admin-inboxes.js';

// The admin inbox list's query and row, shared by its controllers so /docs and the validation never disagree.

export const adminMailboxQuery = mailboxListQuery.extend({
  search: searchParam.meta({ description: 'Part of the address, any case' }),
  status: z
    .enum(ADMIN_MAILBOX_STATUSES)
    .optional()
    .meta({ description: 'A stored status, or "sending": a ready inbox that sent campaign mail today' }),
  workspaceId: idSchema.optional().meta({ description: 'Only this workspace' }),
});

export const adminMailboxRow = mailboxSummary.extend({
  workspaceId: z.string(),
  workspaceName: z.string(),
  displayStatus: z
    .enum(ADMIN_MAILBOX_STATUSES)
    .meta({ description: 'The status to show: "sending" for a ready inbox that sent campaign mail today' }),
  sentToday: z.number().meta({ description: 'Campaign emails sent today' }),
  dailyLimit: z.number(),
});
