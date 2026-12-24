import { z } from 'zod';
import { pageQuerySchema, searchParam } from '../http/paging.js';
import { idSchema } from '../http/parse-body.js';
import { LEAD_STATUSES } from '../leads/lead.schema.js';
import {
  CAMPAIGN_HOURS_END,
  CAMPAIGN_HOURS_START,
  CAMPAIGN_WEEKDAYS,
  EMAIL_VERSIONS_MAX,
  FOLLOW_UP_OFFSET_DAYS,
} from '../sending/limits.js';
import { CAMPAIGN_SEND_FROM, CAMPAIGN_STATUSES } from './campaign.schema.js';
import { campaignDraftFieldsSchema, DRAFT_SAID_MAX, DRAFT_SAID_MIN } from './campaign-draft.js';
import { unknownMergeTags } from './merge.js';

// The shapes the campaign routes take and give, as zod, so validation and the docs are one thing.

export const CAMPAIGN_NAME_MAX = 80;
export const SUBJECT_MAX = 200;
export const BODY_MAX = 10_000;
// The intro and FOLLOW_UP_OFFSET_DAYS follow-ups.
export const STEPS_MAX = 1 + FOLLOW_UP_OFFSET_DAYS.length;
export const MAILBOXES_MAX = 200;

export const noUnknownTags = (text: string, context: z.RefinementCtx) => {
  const unknown = unknownMergeTags(text);
  if (unknown.length) {
    context.addIssue({ code: 'custom', message: `Unknown tag: ${unknown.join(', ')}` });
  }
};

const wordingSchema = z.object({
  // Only the intro's subject is sent: a follow-up answers in the same thread (stepsSchema).
  subject: z.string().trim().max(SUBJECT_MAX).default('').superRefine(noUnknownTags),
  body: z.string().trim().min(1).max(BODY_MAX).superRefine(noUnknownTags),
});

export const stepSchema = wordingSchema.extend({
  // Days after the intro; the first step is always 0.
  offsetDays: z.number().int().min(0).max(60),
  // Versions B and C (email-versions.ts); the step's own subject and body are version A.
  versions: z
    .array(wordingSchema)
    .max(EMAIL_VERSIONS_MAX - 1)
    .optional(),
});

const stepsSchema = z
  .array(stepSchema)
  .min(1)
  .max(STEPS_MAX)
  .superRefine((steps, context) => {
    if (steps[0]?.offsetDays !== 0) context.addIssue({ code: 'custom', message: 'The first email goes on day 0' });
    if (!steps[0]?.subject) context.addIssue({ code: 'custom', message: 'The first email needs a subject' });
    // Each version of the first email starts its own thread, so each needs its own subject.
    if (steps[0]?.versions?.some((version) => !version.subject)) {
      context.addIssue({ code: 'custom', message: 'Every version of the first email needs a subject' });
    }
    for (let i = 1; i < steps.length; i += 1) {
      const previous = steps[i - 1]?.offsetDays ?? 0;
      if ((steps[i]?.offsetDays ?? 0) <= previous) {
        context.addIssue({ code: 'custom', message: 'Each follow-up comes after the one before' });
      }
    }
  });

/**
 * A campaign's own send days and hours. They can only narrow the safe window (CLAUDE.md, Sending Safety): working
 * days, CAMPAIGN_HOURS_START to CAMPAIGN_HOURS_END in the workspace's timezone.
 */
export const sendWindowSchema = z
  .object({
    days: z
      .array(z.number().int().min(0).max(6))
      .min(1, 'Choose at least one day')
      .max(CAMPAIGN_WEEKDAYS.length)
      .refine((days) => days.every((day) => CAMPAIGN_WEEKDAYS.includes(day)), 'We send Monday to Friday only')
      .refine((days) => new Set(days).size === days.length, 'Each day once'),
    fromHour: z
      .number()
      .int()
      .min(CAMPAIGN_HOURS_START, `Sending starts at ${CAMPAIGN_HOURS_START}:00 at the earliest`)
      .max(CAMPAIGN_HOURS_END - 1),
    untilHour: z
      .number()
      .int()
      .min(CAMPAIGN_HOURS_START + 1)
      .max(CAMPAIGN_HOURS_END, `Sending stops at ${CAMPAIGN_HOURS_END}:00 at the latest`),
  })
  .refine((window) => window.fromHour < window.untilHour, 'Until has to be later than From');
export type SendWindowInput = z.infer<typeof sendWindowSchema>;

export const campaignInputSchema = z.object({
  name: z.string().trim().min(1).max(CAMPAIGN_NAME_MAX),
  mailboxIds: z.array(idSchema).max(MAILBOXES_MAX).default([]),
  // `all` sends from every ready inbox in the workspace, so new ones join by themselves; `chosen` only from mailboxIds.
  sendFrom: z.enum(CAMPAIGN_SEND_FROM).optional(),
  // The saved email the steps were taken from, so the saved email can say which campaigns use it.
  templateId: idSchema.nullable().optional(),
  steps: stepsSchema,
  // Null (or absent) means the full window.
  sendWindow: sendWindowSchema.nullable().optional(),
  // Counting opens adds a tiny image to every email; off by default (CAMPAIGN_OPEN_TRACKING_DEFAULT).
  openTracking: z.boolean().optional(),
});

/** What the customer said about the campaign, and the draft so far when they ask for a change (docs/campaigns.md). */
export const campaignDraftAskSchema = z.object({
  said: z
    .string()
    .trim()
    .min(DRAFT_SAID_MIN, 'Say a little more about who you want to reach')
    .max(DRAFT_SAID_MAX)
    .meta({ example: 'Owners of vegan cafés in Bristol. We make oat milk and want to offer them a free case.' }),
  current: campaignDraftFieldsSchema.optional(),
});
export type CampaignDraftAsk = z.infer<typeof campaignDraftAskSchema>;

export const campaignDraftPlanSchema = campaignDraftFieldsSchema.extend({
  outcome: z.literal('draft'),
  // How many businesses the company search counts for the draft's filters; null when it could not be counted.
  estimate: z.number().int().nullable(),
  // True when too few were found and the search was made wider to find more (draft-search.ts).
  widened: z.boolean(),
  // Who the plan aimed at instead of what was literally said, and why; empty when it took them at their word.
  why: z.string(),
  // What was really searched, so the customer can see the count is for what they meant.
  searched: z.object({ industries: z.array(z.string()), keywords: z.array(z.string()), places: z.array(z.string()) }),
});
// One short question when the kind of business is unclear, or a polite no for what Leadoko does not do.
export const campaignDraftMessageSchema = z.object({ outcome: z.enum(['question', 'cannot']), message: z.string() });
export const campaignDraftReplySchema = z.union([campaignDraftPlanSchema, campaignDraftMessageSchema]);
export type CampaignDraftReply = z.infer<typeof campaignDraftReplySchema>;
export type CampaignInput = z.infer<typeof campaignInputSchema>;

export const campaignPatchSchema = campaignInputSchema.partial();
export type CampaignPatch = z.infer<typeof campaignPatchSchema>;

export const campaignListQuery = pageQuerySchema.extend({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  search: searchParam,
});

export const leadCountsSchema = z.object(Object.fromEntries(LEAD_STATUSES.map((status) => [status, z.number()])));

/** How it's going: people emailed, opened (only when the campaign counts opens), replied, and interested. */
export const campaignStatsSchema = z.object({
  emailed: z.number(),
  opened: z.number(),
  replied: z.number(),
  interested: z.number(),
});

export const campaignViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(CAMPAIGN_STATUSES),
  mailboxIds: z.array(z.string()),
  sendFrom: z.enum(CAMPAIGN_SEND_FROM),
  templateId: z.string().optional(),
  steps: z.array(
    stepSchema.extend({
      // Per version, A first; zeros in the list, which skips counting them.
      results: z.array(z.object({ sent: z.number(), opened: z.number(), replied: z.number() })),
    })
  ),
  sendWindow: sendWindowSchema.optional(),
  openTracking: z.boolean(),
  counts: leadCountsSchema,
  stats: campaignStatsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CampaignView = z.infer<typeof campaignViewSchema>;

/** The default sequence a new campaign starts with: an intro and the three follow-ups on day 3, 5 and 7. */
export function defaultStepOffsets(): number[] {
  return [0, ...FOLLOW_UP_OFFSET_DAYS];
}
