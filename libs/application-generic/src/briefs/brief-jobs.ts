import type { JobsOptions } from 'bullmq';
import { z } from 'zod';
import { idSchema } from '../http/parse-body.js';

// The jobs lead finding uses (leadoko-schema.html, queues): leads.fill (top up one brief's waiting list) and
// leads.morning (one brief's morning pick for one local day). Unknown fields are ignored, so a job queued by an older
// or newer release still runs.

const fillJobSchema = z.object({ workspaceId: idSchema, briefId: idSchema });
export type FillJob = z.infer<typeof fillJobSchema>;

const morningJobSchema = z.object({
  workspaceId: idSchema,
  briefId: idSchema,
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type MorningJob = z.infer<typeof morningJobSchema>;

/** The job, or null for a payload no release ever queued (it is dropped, not retried). */
export function parseFillJob(payload: unknown): FillJob | null {
  const parsed = fillJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function parseMorningJob(payload: unknown): MorningJob | null {
  const parsed = morningJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

/** One fill per brief per scheduler slot, so two engines planning the same slot queue one job. */
export function fillJobOptions(briefId: string, slot: number): JobsOptions {
  return { jobId: `fill-${briefId}-${slot}`, attempts: 3 };
}

/** One morning per brief per local day: a retry or a second scheduler never runs a day twice. */
export function morningJobOptions(briefId: string, day: string): JobsOptions {
  return { jobId: `morning-${briefId}-${day}`, attempts: 3 };
}
