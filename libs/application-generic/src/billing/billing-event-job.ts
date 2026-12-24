import type { JobsOptions } from 'bullmq';
import { z } from 'zod';

// The billing.event job: one Stripe event, by id. The worker reads the event back from Stripe rather than trusting
// what was queued, so the job carries no customer data and a retry always sees Stripe's current state.

const ATTEMPTS = 8;
const RETRY_BACKOFF_MS = 30_000;

export const billingEventJobSchema = z.object({ eventId: z.string().regex(/^evt_[A-Za-z0-9]+$/) });
export type BillingEventJob = z.infer<typeof billingEventJobSchema>;

/** One job per event, so Stripe sending it twice queues it once. */
export function billingEventJobOptions(eventId: string): JobsOptions {
  return {
    jobId: `stripe-${eventId}`,
    attempts: ATTEMPTS,
    // 30 s, 1, 2, 4, 8, 16, 32 and 64 minutes: rides out a Stripe or database blip of about two hours.
    backoff: { type: 'exponential', delay: RETRY_BACKOFF_MS },
  };
}

/** The job, or null for a payload no release ever queued (it is dropped, not retried). */
export function parseBillingEventJob(payload: unknown): BillingEventJob | null {
  const parsed = billingEventJobSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}
