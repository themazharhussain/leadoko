/**
 * The admin dashboard's data, as the API returns it (libs/admin on the backend).
 * Dates are ISO strings.
 */

export type Overview = {
  workspaces: number;
  mailboxes: { total: number; needsAttention: number };
  domains: { total: number; failing: number };
  signupsLast7Days: number;
  // Not sent by GET /admin/overview yet; shown only when present.
  trials?: number;
  sentToday?: number;
  campaignsFlying?: number;
  interestedThisMonth?: number;
  /** Average across campaigns, in percent. */
  bounceRate?: number;
};

export type WorkspaceRow = {
  id: string;
  name: string;
  ownerEmail: string | null;
  members: number;
  mailboxes: number;
  createdAt: string;
  ownerName: string | null;
  // The customer's website (their first domain), under the name; null until they add one.
  domain: string | null;
  state: WorkspaceState;
  plan: string;
  emailsThisMonth: number;
  emailLimit: number;
  // Replies to campaign emails nobody has dealt with yet.
  interested: number;
};

/** The plan as staff see it, or paused by staff. */
export type WorkspaceState = 'trial' | 'trial_ended' | 'active' | 'payment_due' | 'stopped' | 'paused';

export type AdminBilling = {
  amountMinor: number;
  currency: string;
  renewsAt: string | null;
  // Set when the customer cancelled: the plan runs until then.
  endsAt: string | null;
  owing: boolean;
  card: { brand: string; last4: string; expMonth: number; expYear: number } | null;
  nextPlan: { emailsPerMonth: number; amountMinor: number; startsAt: string } | null;
};

export type AdminInvoice = {
  id: string;
  number: string;
  date: string;
  totalMinor: number;
  taxMinor: number;
  currency: string;
  status: string;
  pdfUrl: string | null;
};

export type WorkspaceDetail = {
  id: string;
  name: string;
  createdAt: string;
  domain: string | null;
  state: WorkspaceState;
  pause: { at: string; by: string; reason: string } | null;
  owner: { name: string; email: string; lastSignInAt: string | null } | null;
  plan: { emailsPerMonth: number; onTrial: boolean } | null;
  usage: { used: number; allowance: number };
  // What a paying customer pays, from our billing record; null on a trial.
  billing: AdminBilling | null;
  members: {
    userId: string;
    email: string;
    name: string;
    role: 'owner' | 'admin' | 'member';
    lastSignInAt: string | null;
  }[];
  mailboxes: number;
  mailboxesNeedingHelp: number;
  campaignsRunning: number;
  mailboxList: { id: string; address: string; status: MailboxStatus }[];
  campaigns: { id: string; name: string; status: AdminCampaignStatus }[];
  domains: number;
};

type InWorkspace = { workspaceId: string; workspaceName: string };

export type MailboxStatus = 'connected' | 'ageing' | 'testing' | 'warming' | 'ready' | 'paused' | 'reconnect';
/** What the list shows: the stored status, or "sending" for a ready client inbox that sent campaign mail today. */
export type MailboxDisplayStatus = MailboxStatus | 'sending';
export type MailboxKind = 'client' | 'seed';

export type AdminMailbox = InWorkspace & {
  id: string;
  address: string;
  displayName?: string;
  kind: MailboxKind;
  provider: 'google' | 'microsoft' | 'imap';
  auth: 'app_password' | 'oauth' | 'delegation' | 'password';
  status: MailboxStatus;
  displayStatus: MailboxDisplayStatus;
  grantId?: string;
  /** Warm-up mail reaching the inbox over 7 days, out of 100; null with too little mail yet. */
  score?: number | null;
  /** Day of warm up, 1 to 21, while warming. */
  warmupDay?: number;
  /** Warm-up emails planned a day. */
  warmupTarget: number;
  /** Whether the brakes slowed or paused warm-up, and why. */
  health?: 'normal' | 'slow' | 'paused';
  healthReason?: string;
  /** Campaign emails sent today, and the most it may send a day. */
  sentToday: number;
  dailyLimit: number;
  // Not sent by GET /admin/mailboxes yet; shown only when present.
  /** Sign-in checks refused in a row. */
  failingChecks?: number;
};

export type HealthBand = 'healthy' | 'watch' | 'throttled' | 'quarantined' | 'blocked';
export type HealthReason = 'inbox_rate_low' | 'spam_landing' | 'bounces_high' | 'blocklisted' | 'dns_broken';

/** One day of an inbox's last 30: what it sent and where its warm-up mail landed (null with nothing placed). */
export type MailboxSeriesPoint = { day: string; warmupSent: number; campaignSent: number; inboxRate: number | null };

export type AdminMailboxDetail = AdminMailbox & {
  warmup: {
    day: number;
    target: number;
    startedAt?: string;
    mode: 'normal' | 'recovery';
    readyAt?: string;
    health?: 'normal' | 'slow' | 'paused';
    healthReason?: string;
  };
  /** The brakes' stored verdict. */
  verdict?: {
    band: HealthBand;
    reason?: HealthReason;
    coldFactor: number;
    spamRate7d?: number;
    bounceRate30d?: number;
    heldUntil?: string;
    checkedAt?: string;
  };
  /** The last 30 days, oldest first. */
  series: MailboxSeriesPoint[];
};

/** One inbox's real counts over a period: the same figures a customer sees in their own panel. */
export type AdminInboxCounts = {
  warmup: { sent: number; received: number };
  cold: { sent: number; followUps: number; replies: number; bounces: number; optOuts: number };
};
export type AdminInboxStatsReply = {
  days: number;
  items: AdminInboxCounts[];
  totals: AdminInboxCounts;
};

/** One inbox's email signature, as the admin panel edits it. */
export type AdminSignature = {
  html: string;
  append: boolean;
  source: 'default' | 'manual' | 'provider';
  importedAt?: string;
  canImport: boolean;
};
export type AdminSignatureImport = { result: 'imported' | 'empty'; signature: AdminSignature };

export type AlertKind = 'mailbox_paused' | 'mailbox_slowed' | 'blocklisted' | 'reputation_block' | 'dns_failing';

export type AdminAlert = InWorkspace & {
  kind: AlertKind;
  at: string;
  /** Plain words, the same the customer was given. */
  reason: string;
  mailboxId?: string;
  address?: string;
  domainId?: string;
  domain?: string;
};

export type AdminAlerts = { items: AdminAlert[]; counts: Record<AlertKind, number> };

export type ReceivingProvider = 'google' | 'microsoft' | 'yahoo' | 'other';

export type SeedLoadRow = {
  provider: ReceivingProvider;
  seeds: number;
  /** Warm-up emails these seeds received over the window. */
  received: number;
  averagePerSeedPerDay: number;
  /** Over the limit: a new batch of seeds is due. */
  buyMore: boolean;
};

export type SeedLoad = { windowDays: number; buyMoreAbove: number; providers: SeedLoadRow[] };

export type DnsState = 'passing' | 'failing' | 'unknown';

export type AdminDomain = InWorkspace & {
  id: string;
  name: string;
  provider: 'google' | 'microsoft' | 'other';
  dns: {
    state: DnsState;
    spf: boolean;
    dkim: boolean;
    dmarc: boolean;
    dmarcPolicy?: string;
    problems: string[];
    checkedAt?: string;
    failingSince?: string;
  };
  /** Not sent by GET /admin/domains yet; shown only when present. */
  blocklists?: string[];
};

export type AuditEntry = InWorkspace & {
  id: string;
  at: string;
  userId: string;
  userEmail: string | null;
  action: string;
  targetId?: string;
  details?: Record<string, unknown>;
};

// Operations (GET /admin/campaigns, /admin/jobs, /admin/controls)

export type AdminCampaignStatus = 'draft' | 'active' | 'paused';

export type AdminLeadStatus = 'queued' | 'active' | 'replied' | 'bounced' | 'opted_out' | 'finished';

export type AdminCampaign = InWorkspace & {
  id: string;
  name: string;
  status: AdminCampaignStatus;
  /** People in the campaign, by where they are. */
  counts: Record<AdminLeadStatus, number>;
  /** Emails that reached a provider, all time and since midnight UTC. */
  sent: number;
  sentToday: number;
  /** Bounced people out of everyone emailed, in percent. */
  bounceRate: number;
  createdAt: string;
};

/** One queue's depth as BullMQ counts it. Completed jobs are kept a day and failed ones a week. */
export type QueueStats = {
  name: string;
  waiting: number;
  active: number;
  delayed: number;
  completed: number;
  failed: number;
};

/** Failed jobs sharing the first line of their reason. */
export type FailureGroup = {
  reason: string;
  queue: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  /** The name of one job in the group. */
  sample: string;
};

export type Jobs = { queues: QueueStats[]; failures: FailureGroup[] };

/** An emergency switch as the engine booted with it. Changed in the server settings, never from here. */
export type Control = { key: string; title: string; what: string; on: boolean };

export type CreditsProvider = 'hunter' | 'millionverifier' | 'claude' | 'zapmail';

/** One paid provider: its balance read live, and this month's use from our own records. */
export type ProviderCredits = {
  provider: CreditsProvider;
  paidCalls: number;
  cachedCalls: number;
  costMicroUsd: number;
  balance: {
    left: number;
    total: number | null;
    used: number | null;
    resetsAt: string | null;
    plan: string | null;
  } | null;
  balanceMissing: 'not_set_up' | 'unavailable' | 'not_offered' | null;
};

export type Credits = { monthStart: string; providers: ProviderCredits[] };
