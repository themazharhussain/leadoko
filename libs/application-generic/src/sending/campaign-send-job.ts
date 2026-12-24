import { createHash } from 'node:crypto';
import type { JobsOptions } from 'bullmq';
import { z } from 'zod';
import { idSchema } from '../http/parse-body.js';
import { CAMPAIGN_SEND_ATTEMPTS, SEND_RETRY_BACKOFF_MS } from './limits.js';

// The campaign.send job: one reserved step for one lead, by the ids of its `sends` row. The email itself is the
// outbound reservation under `key`, so the job can never send something that was not reserved.

// Unknown fields are ignored, so a job queued by an older or newer release still runs.
const campaignSendJobSchema = z.object({
  workspaceId: idSchema,
  campaignId: idSchema,
  leadId: idSchema,
  step: z.number().int().min(0),
  key: z.string().min(1).max(300),
});

export type CampaignSendJob = z.infer<typeof campaignSendJobSchema>;

/** The job, or null for a payload no release ever queued (it is dropped, not retried). */
export function parseCampaignSendJob(payload: unknown): CampaignSendJob | null {
  const parsed = campaignSendJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/** One job per reservation, delayed until the step is due. Queueing the same key twice keeps one job. */
export function campaignSendJobOptions(key: string, dueAt: Date, now: Date): JobsOptions {
  return {
    jobId: `campaign-send-${createHash('sha256').update(key).digest('hex').slice(0, 40)}`,
    delay: Math.max(0, dueAt.getTime() - now.getTime()),
    attempts: CAMPAIGN_SEND_ATTEMPTS,
    backoff: { type: 'exponential', delay: SEND_RETRY_BACKOFF_MS },
  };
}
