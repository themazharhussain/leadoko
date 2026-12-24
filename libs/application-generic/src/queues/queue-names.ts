/** Every queue key in Valkey starts with this, for the api's producers and the engine's workers alike. */
export const QUEUE_PREFIX = 'leadoko';

// Every queue in one place, named as in the blueprint, so producers and consumers can never drift apart.
export const QUEUES = {
  WARMUP_PLAN: 'warmup.plan',
  WARMUP_SEND: 'warmup.send',
  // The nightly look across the warm-up network for patterns (docs/warmup-patterns.md).
  WARMUP_SELF_CHECK: 'warmup.self-check',
  WARMUP_LIBRARY: 'warmup.library',
  SEED_ACT: 'seed.act',
  // One check for new mail in one mailbox, processed only by the sender role (docs/reading.md).
  MAILBOX_POLL: 'mailbox.poll',
  // The scheduler's tick that queues a mailbox.poll for every mailbox.
  MAILBOX_POLL_PLAN: 'mailbox.poll-plan',
  // A stored inbound message, for the modules that act on it (seed actions, reply handling).
  INBOUND_RECEIVED: 'inbound.received',
  // A bounce the word lists could not place, asked of Claude off the read path (docs/reading.md, Bounce cause).
  BOUNCE_CLASSIFY: 'bounce.classify',
  REPLY_CLASSIFY: 'reply.classify',
  // The scheduler's tick that queues leads.fill and leads.morning for the briefs that need them (outreach.md §5, §6).
  LEADS_PLAN: 'leads.plan',
  LEADS_FILL: 'leads.fill',
  // One found or imported person to add to a campaign (libs/application-generic/src/leads/lead-add-job.ts), processed by the worker role.
  LEADS_ADD: 'leads.add',
  LEADS_MORNING: 'leads.morning',
  LEAD_ENRICH: 'lead.enrich',
  CAMPAIGN_PLAN: 'campaign.plan',
  CAMPAIGN_SEND: 'campaign.send',
  HEALTH_NIGHTLY: 'health.nightly',
  // The Monday email to every workspace's owners and admins with last week's numbers (docs/portal.md).
  SUMMARY_WEEKLY: 'summary.weekly',
  MAILBOX_IMPORT: 'mailbox.import',
  GRANTS_CHECK: 'grants.check',
  DOMAIN_CHECK: 'domain.check',
  LOGINS_CHECK: 'logins.check',
  // Every email from a connected mailbox, processed only by the engine's sender role (docs/sending.md).
  MAILBOX_SEND: 'mailbox.send',
  SEND_RECLAIM: 'send.reclaim',
  // One email to one of our own users (an alert, the weekly report), sent with retries (libs/application-generic/src/notify/email-outbox.ts).
  SYSTEM_EMAIL: 'system.email',
  // One Stripe webhook event, acted on once by the worker (libs/application-generic/src/billing/billing-events.service.ts).
  BILLING_EVENT: 'billing.event',
  // Deletes rows whose time is up (libs/application-generic/src/cleanup), as MongoDB's TTL indexes used to.
  DB_CLEANUP: 'db.cleanup',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
