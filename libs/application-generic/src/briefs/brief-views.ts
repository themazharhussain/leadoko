import type { Brief, Pick, RunLog, WaitlistEntry } from '@leadoko/dal/db';
import { z } from 'zod';
import { type SearchPlan, searchPlanSchema } from '../providers/ai/lead-prompts.js';
import { VERIFICATIONS, type Verification } from '../providers/shared/person.schema.js';
import { LEAD_MODES } from '../workspaces/workspace.schema.js';
import { BRIEF_STATUSES, type BriefStatus, PAUSED_REASONS, type PausedReason } from './brief.schema.js';
import { PICK_STATUSES, type PickStatus } from './pick.schema.js';
import { WAITLIST_STATUSES, type WaitlistStatus } from './waitlist.schema.js';

// What the API returns for lead finding, as zod (for /docs) and the functions that make it from records. Only the
// workspace's own records are read; shared companies and people never appear here.

export const briefCounts = z.object({
  waiting: z.number(),
  toReview: z.number(),
  queued: z.number(),
  slicesOpen: z.number(),
  slicesDone: z.number(),
});

type LeadMode = (typeof LEAD_MODES)[number];

export const briefView = z.object({
  id: z.string(),
  campaignId: z.string(),
  text: z.string(),
  plan: searchPlanSchema,
  status: z.enum(BRIEF_STATUSES),
  pausedReason: z.enum(PAUSED_REASONS).optional(),
  mode: z.enum(LEAD_MODES),
  allowRisky: z.boolean(),
  dailyNeed: z.number(),
  lastRunAt: z.string().optional(),
  lastNewCompanyAt: z.string().optional(),
  widenNoticeSentAt: z.string().optional(),
  createdAt: z.string(),
  counts: briefCounts.optional(),
});
export type BriefView = z.infer<typeof briefView>;

export type BriefDoc = Brief;

export function toBriefView(brief: BriefDoc, counts?: z.infer<typeof briefCounts>): BriefView {
  return {
    id: brief.id,
    campaignId: brief.campaignId,
    text: brief.text,
    plan: brief.plan as SearchPlan,
    status: brief.status as BriefStatus,
    ...(brief.pausedReason ? { pausedReason: brief.pausedReason as PausedReason } : {}),
    mode: brief.mode as LeadMode,
    allowRisky: brief.allowRisky,
    dailyNeed: brief.dailyNeed,
    ...(brief.lastRunAt ? { lastRunAt: brief.lastRunAt.toISOString() } : {}),
    ...(brief.lastNewCompanyAt ? { lastNewCompanyAt: brief.lastNewCompanyAt.toISOString() } : {}),
    ...(brief.widenNoticeSentAt ? { widenNoticeSentAt: brief.widenNoticeSentAt.toISOString() } : {}),
    createdAt: brief.createdAt.toISOString(),
    ...(counts ? { counts } : {}),
  };
}

export const waitlistView = z.object({
  id: z.string(),
  domain: z.string(),
  name: z.string().optional(),
  score: z.number(),
  reason: z.string(),
  scored: z.boolean(),
  status: z.enum(WAITLIST_STATUSES),
  skipReason: z.string().optional(),
  addedAt: z.string(),
  takenAt: z.string().optional(),
});

export function toWaitlistView(entry: WaitlistEntry) {
  return {
    id: entry.id,
    domain: entry.domain,
    ...(entry.name ? { name: entry.name } : {}),
    score: entry.score,
    reason: entry.reason,
    scored: entry.scored,
    status: entry.status as WaitlistStatus,
    ...(entry.skipReason ? { skipReason: entry.skipReason } : {}),
    addedAt: entry.createdAt.toISOString(),
    ...(entry.takenAt ? { takenAt: entry.takenAt.toISOString() } : {}),
  };
}

export const pickView = z.object({
  id: z.string(),
  email: z.string(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  title: z.string().optional(),
  companyName: z.string().optional(),
  companyDomain: z.string(),
  verification: z.enum(VERIFICATIONS),
  openingLines: z.array(z.string()),
  score: z.number(),
  reason: z.string(),
  status: z.enum(PICK_STATUSES),
  day: z.string(),
  pickedAt: z.string(),
});

export function toPickView(pick: Pick) {
  return {
    id: pick.id,
    email: pick.email,
    ...(pick.firstName ? { firstName: pick.firstName } : {}),
    ...(pick.lastName ? { lastName: pick.lastName } : {}),
    ...(pick.title ? { title: pick.title } : {}),
    ...(pick.companyName ? { companyName: pick.companyName } : {}),
    companyDomain: pick.companyDomain,
    verification: pick.verification as Verification,
    openingLines: pick.openingLines,
    score: pick.score,
    reason: pick.reason,
    status: pick.status as PickStatus,
    day: pick.day,
    pickedAt: pick.createdAt.toISOString(),
  };
}

export const runView = z.object({
  id: z.string(),
  day: z.string(),
  needed: z.number(),
  taken: z.number(),
  creditsUsed: z.number(),
  checks: z.number(),
  skipped: z.record(z.string(), z.number()),
  stoppedBecause: z.string().optional(),
});

export function toRunView(run: RunLog) {
  return {
    id: run.id,
    day: run.day,
    needed: run.needed,
    taken: run.taken,
    creditsUsed: run.creditsUsed,
    checks: run.checks,
    skipped: run.skipped,
    ...(run.stoppedBecause ? { stoppedBecause: run.stoppedBecause } : {}),
  };
}

export const creditsView = z.object({
  month: z.string(),
  allowance: z.number(),
  used: z.number(),
  remaining: z.number(),
  // Company searches started today, against dailyCap.
  searchesToday: z.number(),
  dailyCap: z.number(),
});
