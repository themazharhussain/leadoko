import type { JobsOptions } from 'bullmq';
import { z } from 'zod';
import { idSchema } from '../../http/parse-body.js';
import { SEED_ACTION_ATTEMPTS, SEED_ACTION_BACKOFF_MS } from '../shared/limits.js';
import { SEED_ACTIONS, type SeedAction } from './seed-plan.js';

// seed.act: one action on one received warm-up email, run by the sender role. Unknown fields are ignored, so a job
// queued by an older or newer release still runs.

const seedActJobSchema = z.object({ workspaceId: idSchema, inboundId: idSchema, action: z.enum(SEED_ACTIONS) });
export type SeedActJob = z.infer<typeof seedActJobSchema>;

/** The job, or null for a payload no release ever queued (it is dropped, not retried). */
export function parseSeedActJob(payload: unknown): SeedActJob | null {
  const parsed = seedActJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/** One job per message and action, so planning it again (a re-announced message, a restart) queues nothing new. */
export function seedActJobOptions(inboundId: string, action: SeedAction, delayMs: number): JobsOptions {
  return {
    jobId: `seed-act-${inboundId}-${action}`,
    delay: Math.max(0, Math.round(delayMs)),
    attempts: SEED_ACTION_ATTEMPTS,
    backoff: { type: 'exponential', delay: SEED_ACTION_BACKOFF_MS },
  };
}
