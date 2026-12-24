// The shapes of the jsonb columns, named in schema.prisma with `/// [TypeName]`. prisma-json-types-generator puts
// them on the generated client, so `mailbox.health.band` is typed. Dates inside these objects are stored as ISO
// strings and turned back into Date objects on every read (json-dates.ts), so the types say Date.

type HealthBand = 'healthy' | 'throttled' | 'quarantined' | 'blocked';
type HealthReason = 'bounces_high' | 'blocklisted' | 'dns_broken';
type Security = 'tls' | 'starttls';
type MailboxStatus = 'ready' | 'paused' | 'reconnect';
type ImportRowResult = 'queued' | 'connected' | 'updated' | 'failed' | 'needs_sign_in' | 'unsupported' | 'duplicate';
type Verification = 'valid' | 'risky' | 'invalid' | 'unknown';
type WebsiteState = 'live' | 'blocked' | 'parked' | 'dead';

declare global {
  // biome-ignore lint/style/noNamespace: prisma-json-types-generator reads the types from this global namespace.
  namespace PrismaJson {
    // ---- workspaces
    type WorkspacePause = { at: Date; by: string; reason: string };
    // Small, non-secret details only, e.g. { from: "Acme", to: "Acme Ltd" }.
    type AuditDetails = Record<string, unknown>;

    // ---- mailboxes
    type DnsStatus = {
      state: 'passing' | 'failing' | 'unknown';
      spf: boolean;
      dkim: boolean;
      dkimSelectors: string[];
      dmarc: boolean;
      dmarcPolicy?: string;
      mx: boolean;
      problems: string[];
      checkedAt?: Date;
      failingSince?: Date;
    };
    type MailServer = {
      imapHost: string;
      imapPort: number;
      imapSecurity: Security;
      smtpHost: string;
      smtpPort: number;
      smtpSecurity: Security;
      username: string;
      smtpUsername?: string;
      preset?: string;
    };
    type MailboxHealth = {
      band: HealthBand;
      key?: string;
      reason?: HealthReason;
      bounceRate30d?: number;
      coldFactor: number;
      heldUntil?: Date;
      restUntil?: Date;
      checkedAt?: Date;
    };
    type ImapFolderMarker = { path: string; uidValidity: string; uidNext: number };
    type SyncMarker = {
      gmailHistoryId?: string;
      graphDeltaLink?: string;
      imapUidNext?: number;
      graphInboxLink?: string;
      graphJunkLink?: string;
      imapInbox?: ImapFolderMarker;
      imapJunk?: ImapFolderMarker;
      lastSyncedAt?: Date;
    };
    type MailboxSignature = {
      html: string;
      text: string;
      append: boolean;
      source: 'manual' | 'provider';
      importedAt?: Date;
    };
    type CustomerPause = { at: Date; status: MailboxStatus };
    type ImportServer = { imapHost: string; imapPort: number; smtpHost: string; smtpPort: number };
    type ImportRow = {
      line: number;
      address: string;
      displayName?: string;
      signature?: string;
      server?: ImportServer;
      // Sealed with sealSecret; removed from every row the api returns.
      secretSealed?: string;
      result: ImportRowResult;
      reason?: string;
      mailboxId?: string;
    };

    // ---- campaigns and templates
    type CampaignStepVersion = { subject: string; body: string };
    type CampaignStep = { subject: string; body: string; offsetDays: number; versions?: CampaignStepVersion[] };
    type CampaignSendWindow = { days: number[]; fromHour: number; untilHour: number };
    type TemplateVersion = { subject: string; body: string };
    type TemplateEmail = { id: string; waitDays: number; versions: TemplateVersion[] };

    // ---- briefs
    type SkipCounts = Record<string, number>;

    // ---- billing
    type SavedCard = { brand: string; last4: string; expMonth: number; expYear: number };
    type NextPlan = { priceId: string; lookupKey: string; emailsPerMonth: number; amountMinor: number; startsAt: Date };
    type BillingRequest = { userId: string; at: Date };

    // ---- lead data
    type CompanyWebsite = { state: WebsiteState; title?: string; description?: string; checkedAt: Date };
    type VerifyState = { result: Verification; checkedAt: Date };
  }
}

export {};
