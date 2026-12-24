import { createHash } from 'node:crypto';
import type { JobsOptions } from 'bullmq';
import { z } from 'zod';
import { EMAIL_SUBJECTS, type EmailName } from './email-subjects.js';

// The system.email job: one email to one of our own users, by name, with the values its template fills in. The key
// says what the email is about and who it is for ("mailbox/ready|<mailboxId>|<userId>"); the same key is one email,
// however often it is queued (one job id) and however often the job runs (the sender's claim).

const DAY_MS = 86_400_000;
const SEND_ATTEMPTS = 6;
const RETRY_BACKOFF_MS = 60_000;
// A finished job is kept this long, so queueing the same key again in that time adds nothing.
const KEEP_FINISHED_MS = 7 * DAY_MS;

const EMAIL_NAMES = Object.keys(EMAIL_SUBJECTS) as [EmailName, ...EmailName[]];

// Unknown fields are ignored, so a job queued by an older or newer release still runs.
export const systemEmailJobSchema = z.object({
  key: z.string().min(1).max(300),
  name: z.enum(EMAIL_NAMES),
  to: z.email().max(320),
  values: z.record(z.string(), z.unknown()),
});

export type SystemEmailJob = z.infer<typeof systemEmailJobSchema>;

/** The job, or null for a payload no release ever queued (it is dropped, not retried). */
export function parseSystemEmailJob(payload: unknown): SystemEmailJob | null {
  const parsed = systemEmailJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/** A short fixed id for a key, for the job id and the sent marker (BullMQ ids cannot hold every character). */
export function systemEmailId(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 40);
}

export function systemEmailJobOptions(key: string): JobsOptions {
  return {
    jobId: `system-email-${systemEmailId(key)}`,
    attempts: SEND_ATTEMPTS,
    // 1, 2, 4, 8 and 16 minutes: rides out a provider outage of about half an hour.
    backoff: { type: 'exponential', delay: RETRY_BACKOFF_MS },
    removeOnComplete: { age: KEEP_FINISHED_MS / 1000 },
    removeOnFail: { age: KEEP_FINISHED_MS / 1000 },
  };
}
