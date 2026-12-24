/**
 * The customer dashboard's data, as the API returns it. Dates are ISO strings,
 * money is in minor units (pence) with its currency.
 * Mailboxes, domains, company connections and imports match the live backend
 * (libs/mailboxes); the rest has no backend yet.
 */

// Interested

/** GET /replies (live backend: libs/replies): one reply a person wrote to a campaign email. */
export type Reply = {
  id: string;
  name: string;
  role?: string;
  org: string;
  email: string;
  /** The reply's own words, a short excerpt. Empty when none could be read. */
  message: string;
  receivedAt: string;
  /** True once they replied from Leadoko or said they'd dealt with it. */
  handled: boolean;
  /** Set when the answer went from Leadoko; absent when it was dealt with by hand. */
  answeredAt?: string;
  campaignId: string;
  campaignName: string;
  /** The campaign email they answered. */
  sentEmail: EmailSuggestion;
  /** The email account the reply arrived in, which an answer goes out from. */
  fromAddress?: string;
  /** What the person wants, worked out by Leadoko. Absent while it is still being read. */
  label?: ReplyLabel;
};

/** `opted_out` is only ever an exact "please stop" reply; `other` gets no tag, it simply needs reading. */
export type ReplyLabel = 'interested' | 'later' | 'not_interested' | 'opted_out' | 'other';

/** `new`: wants to talk and not answered yet. `handled`: answered or dealt with. */
export type ReplyFilter = 'new' | 'handled';

/** GET /replies/summary: the numbers across the top of Interested. */
export type InterestedSummary = {
  /** Replies waiting for an answer, leaving out people who said no or asked to stop. */
  interested: number;
  emailsSent: number;
  /** Replies in the last seven days. */
  repliesThisWeek: number;
  /** Automatic replies and bounces to campaign emails, looked after without anyone's help. */
  handledForYou: number;
};

// Campaigns (GET /campaigns, live backend: libs/campaigns)

export type CampaignStatus = 'draft' | 'active' | 'paused';

/** One email in the sequence: the first on day 0, each follow-up `offsetDays` after it, in the same thread. */
/** One email of a campaign; its own subject and body are version A, `versions` holds B and C. */
export type CampaignStep = {
  subject: string;
  body: string;
  offsetDays: number;
  versions?: { subject: string; body: string }[];
  /** How each version is doing, A first (only on one campaign, not in the list). */
  results?: { sent: number; opened: number; replied: number }[];
};

export type LeadStatus = 'queued' | 'active' | 'replied' | 'bounced' | 'opted_out' | 'finished';

/** The days (JavaScript weekdays, Monday 1) and local hours a campaign sends in; only ever inside weekdays 8 to 18. */
export type SendWindow = { days: number[]; fromHour: number; untilHour: number };

/** `all`: every ready email account in the workspace, new ones joining by themselves; `chosen`: only `mailboxIds`. */
export type CampaignSendFrom = 'all' | 'chosen';

export type Campaign = {
  id: string;
  name: string;
  status: CampaignStatus;
  /** The email accounts that send it when `sendFrom` is `chosen`; only the ready ones among them do. */
  mailboxIds: string[];
  sendFrom: CampaignSendFrom;
  steps: CampaignStep[];
  /** The saved email the steps came from, if any. */
  templateId?: string;
  /** Absent means the full window: weekdays, 8am to 6pm. */
  sendWindow?: SendWindow;
  /** Counting opens adds a tiny image to each email; off unless the customer turns it on. */
  openTracking: boolean;
  /** People in the campaign, by where they are. */
  counts: Record<LeadStatus, number>;
  /** How it's going: people emailed, opened (a person, only while opens are counted), replied, and interested. */
  stats: CampaignStats;
  createdAt: string;
  updatedAt: string;
};

export type CampaignStats = { emailed: number; opened: number; replied: number; interested: number };

export type CampaignInput = {
  name: string;
  mailboxIds: string[];
  sendFrom?: CampaignSendFrom;
  steps: CampaignStep[];
  templateId?: string | null;
  /** Null goes back to the full window. */
  sendWindow?: SendWindow | null;
  /** Count opens with a tiny image in each email; off by default. */
  openTracking?: boolean;
};

/** What Leadoko made of what the customer said (POST /campaigns/draft). Every field can be changed. */
export type CampaignDraft = {
  name: string;
  /** The kind of business, plural. */
  business: string;
  place: string;
  /** The person to email at each business. */
  who: string;
  offer: string;
  subject: string;
  body: string;
};

/** A plan: the draft, how many businesses the search counts (null when it could not say) and what it searched. */
export type CampaignDraftPlan = CampaignDraft & {
  outcome: 'draft';
  estimate: number | null;
  /** True when too few were found and the search was made wider to find more. */
  widened: boolean;
  searched: { industries: string[]; keywords: string[]; places: string[] };
};

/** One short question when the kind of business is unclear, or a polite no for what Leadoko does not do. */
export type CampaignDraftMessage = { outcome: 'question' | 'cannot'; message: string };

export type CampaignDraftReply = CampaignDraftPlan | CampaignDraftMessage;

/** Who receives a person's mail, read from their domain when they were added. */
export type MailProvider = 'google' | 'microsoft' | 'zoho' | 'yahoo' | 'other';

/** One person in one campaign (GET /campaigns/:id/leads). */
export type Lead = {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  title?: string;
  companyName?: string;
  companyDomain: string;
  mailProvider?: MailProvider;
  verification: 'valid' | 'risky';
  status: LeadStatus;
  stopReason?: 'replied' | 'bounced' | 'opted_out' | 'send_failed' | 'campaign_deleted';
  source: 'csv' | 'finder';
  /** The next email to send: 0 is the first. */
  nextStep: number;
  lastSentAt?: string;
  nextDueAt?: string;
  /** The first time a person opened one of their emails; only while the campaign counts opens. */
  openedAt?: string;
  createdAt: string;
};

/** POST /campaigns/:id/leads/import: what happened to each row of the file. */
export type LeadImportResult = {
  added: number;
  duplicate: number;
  suppressed: number;
  locked: number;
  invalid: number;
  total: number;
};

// Saved emails (templates)

/**
 * One version of an email. Sends split evenly between versions; the best one is used once it's clear. The counts
 * are 0 until campaigns send by version.
 */
export type EmailVersion = { subject: string; body: string; sent: number; opened: number; replied: number };

/** One email in a saved email. The first goes out first; each later one is a reminder sent `waitDays` after the one before. */
export type TemplateEmail = { id: string; waitDays: number; versions: EmailVersion[] };

export type Template = {
  id: string;
  name: string;
  emails: TemplateEmail[];
  /** Campaigns that send it. */
  usedBy: { id: string; name: string }[];
};

/**
 * Where a person is up to: the state of their newest lead (GET /contacts). `opened` is emailed and opened by a
 * person, with no reply yet. `finished` is what older API releases said for a sequence that ended without a reply.
 */
export type PersonState = 'waiting' | 'emailed' | 'opened' | 'replied' | 'bounced' | 'opted_out' | 'finished';

// Contacts and do not contact

/** One person across campaigns (GET /contacts): their newest lead, with the campaign it is in. */
export type Contact = {
  id: string;
  name: string;
  email: string;
  role: string;
  org: string;
  /** Their business's website: what a do not contact entry blocks. */
  website: string;
  /** Absent only when the campaign has since been deleted. */
  campaign?: { id: string; name: string };
  state: PersonState;
  lastEmailedAt?: string;
  /** On a do not contact list, so no campaign ever emails them. */
  doNotContact: boolean;
};

/** A website blocks everyone at that business; an email address blocks one person. */
export type DoNotContactEntry = { id: string; value: string; kind: 'site' | 'email' };

export type DoNotContactList = { id: string; name: string; how: string; addedAt: string; entries: number };

/** Why an address is blocked: put on a list by you, or by an opt-out or a bounce. */
export type DoNotContactReason = 'manual' | 'partner' | 'unsubscribe' | 'bounce' | 'no_thanks';

/** GET /do-not-contact/check: is this website or address blocked, by what, and anything close to it. */
export type DoNotContactCheck = {
  value: string;
  valid: boolean;
  /** `list` is null for an opt-out or a bounce: blocked, but on no list you can edit. */
  match?: DoNotContactEntry & { list: { id: string; name: string } | null; reason: DoNotContactReason };
  similar: (DoNotContactEntry & { list: { id: string; name: string } })[];
};

/** Add contacts: people to email go into a campaign; people you already work with go on do not contact. */
export type ContactImport =
  | { kind: 'email'; campaignId: string; lines: string[] }
  // A dropped spreadsheet, sent whole so names, job titles and companies are kept.
  | { kind: 'email-csv'; campaignId: string; csv: string }
  | { kind: 'do-not-contact'; listName: string; lines: string[] };

/**
 * `alreadyThere`: already in the campaign, or already blocked. `skipped`: people to email who are on do not contact
 * or held by another account. `invalid`: lines that were not an address or a website.
 */
export type ContactImportResult = {
  added: number;
  alreadyThere: number;
  skipped: number;
  invalid: number;
  listId?: string;
};

// Mailboxes (GET /mailboxes)

export type MailboxStatus = 'connected' | 'ageing' | 'testing' | 'warming' | 'ready' | 'paused' | 'reconnect';

export type Mailbox = {
  id: string;
  address: string;
  displayName?: string;
  provider: 'google' | 'microsoft' | 'imap';
  auth: 'app_password' | 'oauth' | 'delegation' | 'password';
  status: MailboxStatus;
  grantId?: string;
  /** Warm-up mail reaching the inbox over the last 7 days, out of 100; null with too little mail to tell yet. */
  score?: number | null;
  /** Day of warm up, 1 to 21, while getting ready. */
  warmupDay?: number;
  /** Whether warm-up is going normally, slowed or paused to protect the email account, and why. */
  health?: 'normal' | 'slow' | 'paused';
  healthReason?: string;
  /** Emails sent today, warm-up and cold together. */
  sentToday?: number;
  /** Today's warm-up target plus, once ready, its cold limit. 0 before warm-up starts. */
  dailyLimit?: number;
  /** The day it is expected at full volume (YYYY-MM-DD), while getting ready. */
  fullVolumeOn?: string;
};

export type MailboxBulkAction = 'pause' | 'start' | 'remove';

/** GET /mailboxes/:id/signature: what campaign emails from this account sign with. */
export type MailboxSignature = {
  html: string;
  text: string;
  /** Added under campaign emails; off when the customer writes it into their own templates. */
  append: boolean;
  /** default: nothing written or brought in yet, so emails sign "Best regards," and the name. */
  source: 'default' | 'manual' | 'provider';
  importedAt?: string;
  /** Only whole company Google accounts can bring in their Gmail signature. */
  canImport: boolean;
};

// Website addresses (GET /domains)

export type Domain = {
  id: string;
  name: string;
  provider: 'google' | 'microsoft' | 'other';
  dns: {
    state: 'passing' | 'failing' | 'unknown';
    spf: boolean;
    /** false means "not confirmed", not "missing". */
    dkim: boolean;
    dmarc: boolean;
    dmarcPolicy?: string;
    /** Plain-words fixes. */
    problems: string[];
    checkedAt?: string;
    failingSince?: string;
  };
  /** Green: SPF and DMARC pass. Amber: DKIM not confirmed, not checked yet, or a reputation bounce. Red: failing. */
  health: DomainHealth;
  /** Email accounts on this address. Not sent by GET /domains yet; shown only when present. */
  mailboxCount?: number;
};

export type DomainHealth = 'green' | 'amber' | 'red';

// Company connections (/mailbox-grants)

export type GrantProvider = 'google' | 'microsoft';

export type Grant = {
  id: string;
  provider: GrantProvider;
  domain: string;
  adminEmail?: string;
  status: 'pending' | 'active' | 'invalid';
  lastError?: string;
  lastCheckedAt?: string;
  /** Google: the admin signed in with Google, so no DNS record is needed. */
  adminSignedIn: boolean;
  /** The record that proves the customer controls the domain, unless the admin signs in instead. */
  dnsRecord: { type: 'TXT'; name: string; value: string };
};

export type GrantUser = { address: string; name?: string; connected: boolean };

export type PickResult = { address: string; result: 'connected' | 'failed'; reason?: string; mailbox?: Mailbox };

// Bulk import (/mailboxes/imports)

export type ImportRowResult =
  | 'queued'
  | 'connected'
  | 'updated'
  | 'failed'
  | 'needs_sign_in'
  | 'unsupported'
  | 'duplicate';

/** POST /mailboxes/imports/check: what importing a CSV would do, before anything is created. */
export type ImportCheck = {
  ready: number;
  total: number;
  problems: { line: number; address?: string; reason: string }[];
};

export type MailboxImport = {
  id: string;
  status: 'running' | 'finished';
  counts: Partial<Record<ImportRowResult, number>>;
  rows: { line: number; address: string; result: ImportRowResult; reason?: string; mailboxId?: string }[];
};

// Connecting (GET /mailboxes/connect/methods, GET /mailboxes/server/settings)

export type ServerSettings = {
  imap: { host: string; port: number; security: 'tls' | 'starttls' };
  smtp: { host: string; port: number; security: 'tls' | 'starttls' };
};

export type ConnectMethods = {
  googleAppPassword: boolean;
  googleWorkspace: { enabled: boolean; clientId?: string; scopes?: string; adminSignIn?: boolean };
  microsoft: boolean;
  microsoftOrg: boolean;
  otherProviders: {
    enabled: boolean;
    listed: { preset: string; label: string; passwordHelp: string; settings: ServerSettings }[];
  };
  bulkImport: { enabled: boolean; maxRows: number };
};

export type DetectedHost = { provider: 'google' | 'microsoft' | 'other'; preset?: string; settings?: ServerSettings };

/** POST /mailboxes/server. `server` is only sent when we don't know the provider. */
export type ServerConnect = {
  address: string;
  password: string;
  displayName?: string;
  preset?: string;
  server?: {
    imapHost: string;
    imapPort: number;
    imapSecurity: 'tls' | 'starttls';
    smtpHost: string;
    smtpPort: number;
    smtpSecurity: 'tls' | 'starttls';
    smtpUsername?: string;
  };
  smtpPassword?: string;
};

// Settings (GET /workspaces/current/business)

/** The business name (also the workspace name) and what they sell, used when Leadoko writes for them. */
export type Business = { name: string; sell: string };

/** GET /workspaces/current/members: a member, or someone invited who has not opened their link yet. */
export type TeamMember = {
  id: string;
  /** Absent while only invited. */
  userId?: string;
  name: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
  status: 'active' | 'invited';
};

// Overview (GET /stats/overview, /stats/inboxes, /alerts)

export type SentSplit = { warmup: number; cold: number };

export type Overview = {
  today: SentSplit;
  thisWeek: SentSplit;
  thisMonth: SentSplit;
  periods: { today: string; weekStart: string; monthStart: string };
};

export type InboxCounts = {
  warmup: { sent: number; received: number };
  cold: { sent: number; followUps: number; replies: number; bounces: number; optOuts: number };
};

export type InboxStats = Mailbox & InboxCounts;

export type InboxStatsReply = {
  days: number;
  items: InboxStats[];
  totals: InboxCounts;
};

export type Alert = {
  id: string;
  level: 'red' | 'amber' | 'info';
  title: string;
  text: string;
  nextStep: string;
  mailboxId?: string;
  domainId?: string;
  at?: string;
};

// Writing

export type Tone = 'friendly' | 'short' | 'formal';

export type EmailSuggestion = { subject: string; body: string };
