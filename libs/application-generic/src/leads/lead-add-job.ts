import type { JobsOptions } from 'bullmq';
import { z } from 'zod';
import { idSchema } from '../http/parse-body.js';

// The leads.add job: one person to add to a campaign, from a CSV import or from lead finding (outreach.md §6, "add
// the lead to the campaign"). The consumer (libs/application-generic/src/leads/leads.service.ts, addFromJob) does the same checks for both
// sources: suppressions, duplicates, the 90-day contact lock and the mail provider lookup.

export const LEAD_SOURCES = ['csv', 'finder'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_VERIFICATIONS = ['valid', 'risky'] as const;
export type LeadVerification = (typeof LEAD_VERIFICATIONS)[number];

export const LEAD_NAME_MAX = 80;
export const LEAD_TITLE_MAX = 120;
export const LEAD_COMPANY_MAX = 120;
export const LEAD_DOMAIN_MAX = 253;
// outreach.md §6 "AI writes 1–2 personal opening lines": short by design.
export const OPENING_LINES_MAX = 600;
export const INTRO_VARIANT_MAX = 40;

// Unknown fields are ignored, so a job queued by an older or newer release still runs.
export const leadAddJobSchema = z.object({
  workspaceId: idSchema,
  campaignId: idSchema,
  briefId: idSchema.optional(),
  email: z.email().max(320),
  firstName: z.string().max(LEAD_NAME_MAX).optional(),
  lastName: z.string().max(LEAD_NAME_MAX).optional(),
  title: z.string().max(LEAD_TITLE_MAX).optional(),
  companyName: z.string().max(LEAD_COMPANY_MAX).optional(),
  companyDomain: z.string().min(1).max(LEAD_DOMAIN_MAX),
  verification: z.enum(LEAD_VERIFICATIONS),
  openingLines: z.string().max(OPENING_LINES_MAX).optional(),
  introVariant: z.string().max(INTRO_VARIANT_MAX).optional(),
  source: z.enum(LEAD_SOURCES),
});

export type LeadAddJob = z.infer<typeof leadAddJobSchema>;

/** The job, or null for a payload no release ever queued (it is dropped, not retried). */
export function parseLeadAddJob(payload: unknown): LeadAddJob | null {
  const parsed = leadAddJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/** One job per person per campaign, so queueing the same person twice adds nothing new. */
export function leadAddJobOptions(job: Pick<LeadAddJob, 'campaignId' | 'email'>): JobsOptions {
  return { jobId: `lead-add-${job.campaignId}-${Buffer.from(job.email.toLowerCase()).toString('base64url')}` };
}
