export const SLICE_STATUSES = ['open', 'done'] as const;
export type SliceStatus = (typeof SLICE_STATUSES)[number];
