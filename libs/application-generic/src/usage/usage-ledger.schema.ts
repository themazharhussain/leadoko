export const USAGE_PROVIDERS = ['hunter', 'millionverifier', 'claude'] as const;
export type UsageProvider = (typeof USAGE_PROVIDERS)[number];

export const USAGE_OPS = [
  'discover',
  'domain_search',
  'verify',
  'plan',
  'score',
  'pick_person',
  'pick_intro',
  'opening_lines',
  'library_write',
  'library_review',
  'bounce_cause',
  'reply_label',
  'write_email',
  'write_reply',
  'draft_campaign',
] as const;
export type UsageOp = (typeof USAGE_OPS)[number];
