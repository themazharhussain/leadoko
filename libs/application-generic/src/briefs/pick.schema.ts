// review: waiting for the customer's tick (review-first mode). queued: handed to the campaign as a leads.add job.
// dismissed: the customer said no to this one.
export const PICK_STATUSES = ['review', 'queued', 'dismissed'] as const;
export type PickStatus = (typeof PICK_STATUSES)[number];
