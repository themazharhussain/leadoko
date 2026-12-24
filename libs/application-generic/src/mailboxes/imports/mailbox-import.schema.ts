export const MAX_IMPORT_ROWS = 500;

export const IMPORT_ROW_RESULTS = [
  'queued',
  'connected',
  'updated',
  'failed',
  'needs_sign_in',
  'unsupported',
  'duplicate',
] as const;
export type ImportRowResult = (typeof IMPORT_ROW_RESULTS)[number];
