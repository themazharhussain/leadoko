import { createHash } from 'node:crypto';
import type { JobsOptions } from 'bullmq';
import { z } from 'zod';
import { idSchema } from '../http/parse-body.js';
import { SEND_MAX_ATTEMPTS, SEND_RETRY_BACKOFF_MS } from './limits.js';

// The mailbox.send job. It carries only the reservation's key and ids; the email itself is read from the
// reservation, so a job can never send something that was not reserved.

// Unknown fields are ignored and the ids are optional, so a job queued by an older or newer release still runs.
const sendJobSchema = z.object({
  key: z.string().min(1).max(300),
  workspaceId: idSchema.optional(),
  mailboxId: idSchema.optional(),
});

export type SendJob = z.infer<typeof sendJobSchema>;

/** The job, or null for a payload no release ever queued (it cannot be sent, so it is dropped, not retried). */
export function parseSendJob(payload: unknown): SendJob | null {
  const parsed = sendJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/**
 * One job id per reservation, so queueing the same key twice keeps one job. Hashed because a caller's key may hold
 * characters BullMQ does not allow in an id.
 */
export function sendJobOptions(key: string): JobsOptions {
  return {
    jobId: `send-${createHash('sha256').update(key).digest('hex').slice(0, 40)}`,
    // One more than the reservation allows: an attempt refused for the lease does not use up a send attempt.
    attempts: SEND_MAX_ATTEMPTS + 1,
    backoff: { type: 'exponential', delay: SEND_RETRY_BACKOFF_MS },
  };
}
