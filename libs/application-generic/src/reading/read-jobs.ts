import type { JobsOptions } from 'bullmq';
import { z } from 'zod';
import { idSchema } from '../http/parse-body.js';
import { BOUNCE_AI_MAX_CHARS } from './bounce-ai-prompt.js';
import {
  BOUNCE_AI_JOB_ATTEMPTS,
  READ_EVERY_MS,
  READ_JITTER_MS,
  READ_JOB_ATTEMPTS,
  READ_RETRY_BACKOFF_MS,
} from './limits.js';

// The jobs reading uses: mailbox.poll (check one mailbox), inbound.received (one stored message, for later modules)
// and bounce.classify (one bounce's masked report, for Claude). Unknown fields are ignored, so a job queued by an older or newer release still runs.

const pollJobSchema = z.object({ workspaceId: idSchema, mailboxId: idSchema });
export type PollJob = z.infer<typeof pollJobSchema>;

const inboundJobSchema = z.object({ workspaceId: idSchema, inboundId: idSchema });
export type InboundReceivedJob = z.infer<typeof inboundJobSchema>;

const bounceCauseJobSchema = z.object({
  workspaceId: idSchema,
  inboundId: idSchema,
  report: z.string().min(1).max(BOUNCE_AI_MAX_CHARS),
});
export type BounceCauseJob = z.infer<typeof bounceCauseJobSchema>;

/** The job, or null for a payload no release ever queued (it is dropped, not retried). */
export function parsePollJob(payload: unknown): PollJob | null {
  const parsed = pollJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function parseInboundJob(payload: unknown): InboundReceivedJob | null {
  const parsed = inboundJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function parseBounceCauseJob(payload: unknown): BounceCauseJob | null {
  const parsed = bounceCauseJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/** Which READ_EVERY_MS slot a moment falls in. */
export function pollSlot(now: Date): number {
  return Math.floor(now.getTime() / READ_EVERY_MS);
}

/**
 * One job id per mailbox per slot, so planning twice in a slot (a second engine, a restart) keeps one job and a
 * slow mailbox never piles up checks. The random delay spreads mailboxes across the start of the slot.
 */
export function pollJobOptions(mailboxId: string, now: Date, random: () => number = Math.random): JobsOptions {
  return {
    jobId: `poll-${mailboxId}-${pollSlot(now)}`,
    delay: Math.floor(random() * READ_JITTER_MS),
    attempts: READ_JOB_ATTEMPTS,
    backoff: { type: 'exponential', delay: READ_RETRY_BACKOFF_MS },
  };
}

/** One job per stored message, so announcing it again (after a crash) queues nothing new. */
export function inboundJobOptions(inboundId: string): JobsOptions {
  return { jobId: `inbound-${inboundId}` };
}

/**
 * One question per stored bounce. The job carries part of a bounce report, so it is deleted the moment it is done and
 * a failed one is kept only a day, never the queue's usual week.
 */
export function bounceCauseJobOptions(inboundId: string): JobsOptions {
  return {
    jobId: `bounce-cause-${inboundId}`,
    attempts: BOUNCE_AI_JOB_ATTEMPTS,
    backoff: { type: 'exponential', delay: READ_RETRY_BACKOFF_MS },
    removeOnComplete: true,
    removeOnFail: { age: 24 * 60 * 60 },
  };
}
