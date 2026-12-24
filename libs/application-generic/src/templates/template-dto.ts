import { z } from 'zod';
import { BODY_MAX, CAMPAIGN_NAME_MAX, noUnknownTags, SUBJECT_MAX } from '../campaigns/campaign-dto.js';
import { pageQuerySchema, searchParam } from '../http/paging.js';

// The shapes the saved email routes take and give, as zod, so validation and the docs are one thing. A version's
// subject and body follow the campaign step rules, so a saved email always fits into a campaign.

// Up to three wordings of one email (A, B, C), and a first email plus this many reminders.
export const TEMPLATE_VERSIONS_MAX = 3;
export const TEMPLATE_EMAILS_MAX = 10;
export const TEMPLATE_WAIT_DAYS_MAX = 60;
// The id the dashboard gives an email; any short safe token, a UUID in practice.
const emailId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'must be an id');

const versionInput = z.object({
  subject: z.string().trim().max(SUBJECT_MAX).default('').superRefine(noUnknownTags),
  // Empty until written: the screen shows "Nothing written yet" and a campaign refuses to start on it.
  body: z.string().trim().max(BODY_MAX).default('').superRefine(noUnknownTags),
});

export const templateEmailInput = z.object({
  waitDays: z.number().int().min(0).max(TEMPLATE_WAIT_DAYS_MAX),
  versions: z.array(versionInput).min(1).max(TEMPLATE_VERSIONS_MAX),
});
export type TemplateEmailInput = z.infer<typeof templateEmailInput>;

const emailWithId = templateEmailInput.extend({ id: emailId });

export const templateCreateBody = z.object({
  name: z.string().trim().min(1).max(CAMPAIGN_NAME_MAX),
  emails: z.array(emailWithId).min(1).max(TEMPLATE_EMAILS_MAX).optional(),
});
export type TemplateCreate = z.infer<typeof templateCreateBody>;

export const templateRenameBody = z.object({ name: z.string().trim().min(1).max(CAMPAIGN_NAME_MAX) });

export const templateListQuery = pageQuerySchema.extend({ search: searchParam });

const versionView = versionInput.extend({
  // Across every campaign built from this saved email (version-stats.service.ts); 0 in the list, which skips them.
  sent: z.number(),
  opened: z.number(),
  replied: z.number(),
});

export const templateView = z.object({
  id: z.string(),
  name: z.string(),
  emails: z.array(emailWithId.extend({ versions: z.array(versionView) })),
  usedBy: z.array(z.object({ id: z.string(), name: z.string() })),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type TemplateView = z.infer<typeof templateView>;
