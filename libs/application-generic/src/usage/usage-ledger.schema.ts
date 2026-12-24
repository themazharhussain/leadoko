export const USAGE_PROVIDERS = ['hunter', 'millionverifier', 'claude', 'zapmail'] as const;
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
  // Zapmail: buying and running our seed network's domains and mailboxes.
  'zm_domain_search',
  'zm_domain_buy',
  'zm_mailbox_create',
  'zm_mailbox_list',
  'zm_forwarding',
  'zm_wallet',
  'zm_addon_buy',
  'zm_tags',
  'zm_removal',
] as const;
export type UsageOp = (typeof USAGE_OPS)[number];
