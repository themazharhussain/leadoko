import { z } from 'zod';
import { pageQuerySchema, searchParam } from '../http/paging.js';
import { idSchema } from '../http/parse-body.js';
import { DO_NOT_CONTACT_LIST_NAME_MAX, DO_NOT_CONTACT_VALUES_PER_REQUEST_MAX } from './limits.js';
import { SUPPRESSION_REASONS } from './suppression.schema.js';

// The shapes the do-not-contact routes take and give, as zod, so validation and the docs are one thing.

// The dashboard's words: a 'site' blocks everyone at the business, an 'email' blocks one person.
export const DO_NOT_CONTACT_ENTRY_KINDS = ['site', 'email'] as const;

const VALUE_MAX = 320;

export const doNotContactListView = z.object({
  id: z.string(),
  name: z.string(),
  how: z.string().meta({ description: 'Where the list came from, in plain words' }),
  addedAt: z.string(),
  entries: z.number(),
});
export type DoNotContactListView = z.infer<typeof doNotContactListView>;

export const doNotContactEntryView = z.object({
  id: z.string(),
  value: z.string(),
  kind: z.enum(DO_NOT_CONTACT_ENTRY_KINDS),
});
export type DoNotContactEntryView = z.infer<typeof doNotContactEntryView>;

const listRef = z.object({ id: z.string(), name: z.string() });
const entryInList = doNotContactEntryView.extend({ list: listRef });

export const doNotContactCheckQuery = z.object({ value: z.string().trim().max(VALUE_MAX) });

export const doNotContactCheckView = z.object({
  value: z.string(),
  valid: z.boolean().meta({ description: 'Whether the text is a website or an address at all' }),
  match: doNotContactEntryView
    .extend({
      // Null for an opt-out or a bounce: blocked, but on no list the customer can edit.
      list: listRef.nullable(),
      reason: z.enum(SUPPRESSION_REASONS),
    })
    .optional(),
  similar: z.array(entryInList),
});
export type DoNotContactCheckView = z.infer<typeof doNotContactCheckView>;

export const doNotContactAddBody = z.object({
  values: z.array(z.string().max(VALUE_MAX)).min(1).max(DO_NOT_CONTACT_VALUES_PER_REQUEST_MAX),
  listId: idSchema.optional().meta({ description: 'Left out: the "Added by hand" list' }),
});
export const doNotContactAddReply = z.object({ added: z.number() });

export const doNotContactListsQuery = pageQuerySchema.extend({ search: searchParam });
export const doNotContactEntriesQuery = pageQuerySchema.extend({ search: searchParam });

export const doNotContactRenameBody = z.object({ name: z.string().trim().min(1).max(DO_NOT_CONTACT_LIST_NAME_MAX) });
