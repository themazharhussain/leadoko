import { z } from 'zod';
import { pageQuerySchema, pageReply, searchParam } from '../http/paging.js';
import { idSchema } from '../http/parse-body.js';
import { CSV_MAX_ROWS } from '../leads/csv-import.js';
import { DO_NOT_CONTACT_LIST_NAME_MAX } from '../leads/limits.js';
import { CONTACT_STATES } from './contact-state.js';
import { CONTACT_CSV_MAX_CHARS, CONTACT_LINE_MAX_CHARS } from './limits.js';

// The shapes the contact routes take and give, as zod, so validation and the docs are one thing.

export const contactsQuery = pageQuerySchema.extend({
  status: z.enum(CONTACT_STATES).optional(),
  campaign: idSchema.optional(),
  search: searchParam,
});
export type ContactsQuery = z.infer<typeof contactsQuery>;

export const contactView = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.string(),
  org: z.string(),
  website: z.string().meta({ description: "The business's domain: what a do not contact website entry blocks" }),
  campaign: z.object({ id: z.string(), name: z.string() }).optional(),
  state: z.enum(CONTACT_STATES),
  lastEmailedAt: z.string().optional(),
  doNotContact: z.boolean(),
});
export type ContactView = z.infer<typeof contactView>;

const stateCounts = z.object(Object.fromEntries([...CONTACT_STATES, 'all'].map((state) => [state, z.number()])));
export const contactsReply = pageReply(contactView).extend({
  counts: stateCounts.meta({ description: 'People per state for the filter in force, before the state is applied' }),
});

const lines = z
  .array(z.string().max(CONTACT_LINE_MAX_CHARS))
  .min(1)
  .max(CSV_MAX_ROWS)
  .meta({ description: 'One address or website per line' });

export const importBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('email'), campaignId: idSchema, lines }),
  // A spreadsheet as dropped: the Email column, and First name, Last name, Job title, Company and Website when present.
  z.object({
    kind: z.literal('email-csv'),
    campaignId: idSchema,
    csv: z
      .string()
      .min(1)
      .max(CONTACT_CSV_MAX_CHARS)
      .meta({ description: 'CSV text with a header row; see the sample in the app' }),
  }),
  z.object({
    kind: z.literal('do-not-contact'),
    listName: z.string().trim().min(1).max(DO_NOT_CONTACT_LIST_NAME_MAX),
    lines,
  }),
]);
export type ImportBody = z.infer<typeof importBody>;

export const importReply = z.object({
  added: z.number(),
  alreadyThere: z.number().meta({ description: 'Already in the campaign, or already blocked' }),
  skipped: z.number().meta({ description: 'People to email who are on do not contact, or held by another account' }),
  invalid: z.number().meta({ description: 'Lines that were not an address or a website' }),
  listId: z.string().optional().meta({ description: 'The do not contact list the upload went into' }),
});
export type ImportReply = z.infer<typeof importReply>;
