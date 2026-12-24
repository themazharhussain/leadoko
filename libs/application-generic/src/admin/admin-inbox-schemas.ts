import { z } from 'zod';
import { searchParam } from '../http/paging.js';
import { idSchema } from '../http/parse-body.js';
import { MAILBOX_KINDS } from '../mailboxes/mailbox.schema.js';
import { mailboxListQuery, mailboxSummary } from '../mailboxes/mailboxes.controller.js';
import { ADMIN_MAILBOX_KINDS, ADMIN_MAILBOX_STATUSES } from './admin-inboxes.js';

// The admin inbox list's query and row, shared by its two controllers so /docs and the validation never disagree.

export const adminMailboxQuery = mailboxListQuery.extend({
  search: searchParam.meta({ description: 'Part of the address, any case' }),
  status: z
    .enum(ADMIN_MAILBOX_STATUSES)
    .optional()
    .meta({ description: 'A stored status, or "sending": a ready client inbox that sent campaign mail today' }),
  kind: z.enum(ADMIN_MAILBOX_KINDS).default('all'),
  workspaceId: idSchema.optional().meta({ description: 'Only this workspace' }),
});

export const adminMailboxRow = mailboxSummary.extend({
  workspaceId: z.string(),
  workspaceName: z.string(),
  kind: z.enum(MAILBOX_KINDS),
  displayStatus: z
    .enum(ADMIN_MAILBOX_STATUSES)
    .meta({ description: 'The status to show: "sending" for a ready client inbox that sent campaign mail today' }),
  sentToday: z.number().meta({ description: 'Campaign emails sent today' }),
  dailyLimit: z.number(),
  warmupTarget: z.number().meta({ description: 'Warm-up emails planned a day' }),
});
