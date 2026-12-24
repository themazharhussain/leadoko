import { z } from 'zod';

// Zapmail's wire shapes and nothing else: every quirk of their API is translated here, so the rest of the code
// speaks Leadoko words. Read with care: Zapmail can answer an error INSIDE an HTTP 200, prices are
// strings of US dollars, counts are sometimes strings, and Google/Microsoft items are listed per provider header.

// Pagination here is page/limit; some endpoints silently ignore wrong parameter names, so these are the only two used.
export const ZAPMAIL_PAGE_LIMIT = 50;

export const ZAPMAIL_PROVIDERS = ['GOOGLE', 'MICROSOFT'] as const;
export type ZapmailProvider = (typeof ZAPMAIL_PROVIDERS)[number];

// The only TLDs Zapmail registers; most have teaser first-year prices and dear renewals.
export const ZAPMAIL_TLDS = ['com', 'net', 'org', 'biz', 'live', 'info', 'co'] as const;

/** A dollars string ("12.99") to integer micro-USD, refusing anything that is not a plain price. */
export function usdToMicroUsd(price: string): number {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(price)) throw new Error(`not a price: ${price}`);
  return Math.round(Number(price) * 1_000_000);
}

// ── The envelope ─────────────────────────────────────────────────────────────────────────────────────────────────

const envelopeSchema = z.object({
  status: z.number().optional(),
  message: z.string().optional(),
  data: z.unknown().optional(),
});

export type ZapmailFailure = 'wallet_low' | 'rate_limited' | 'unavailable' | 'refused';

export type EnvelopeResult =
  | { ok: true; data: unknown; message: string }
  | { ok: false; failure: ZapmailFailure; message: string };

/** Reads a reply's envelope. An error can hide inside an HTTP 200, so both statuses are judged together. */
export function readEnvelope(httpStatus: number, json: unknown): EnvelopeResult {
  const parsed = envelopeSchema.safeParse(json);
  const inner = parsed.success ? (parsed.data.status ?? httpStatus) : httpStatus;
  const message = parsed.success ? (parsed.data.message ?? '') : '';
  const effective = httpStatus >= 400 ? httpStatus : inner;
  if (effective >= 200 && effective <= 299) {
    return { ok: true, data: parsed.success ? parsed.data.data : undefined, message };
  }
  return { ok: false, failure: failureFor(effective, message), message };
}

function failureFor(status: number, message: string): ZapmailFailure {
  if (/wallet|insufficient|balance/i.test(message)) return 'wallet_low';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'unavailable';
  return 'refused';
}

// ── Domain search (POST /v2/domains/available) ───────────────────────────────────────────────────────────────────

const offerSchema = z.object({
  domainName: z.string(),
  status: z.string(),
  isPremiumDomain: z.boolean().optional(),
  domainPrice: z.string(),
  renewPrice: z.string(),
});

const availabilitySchema = z.object({
  exactMatch: offerSchema.nullish(),
  availableDomains: z.array(offerSchema).default([]),
});

export type DomainOffer = {
  name: string;
  available: boolean;
  premium: boolean;
  buyMicroUsd: number;
  renewMicroUsd: number;
};

export function parseAvailability(data: unknown): { exact: DomainOffer | null; similar: DomainOffer[] } {
  const parsed = availabilitySchema.parse(data);
  const offer = (raw: z.infer<typeof offerSchema>): DomainOffer => ({
    name: raw.domainName.toLowerCase(),
    available: raw.status.toUpperCase() === 'AVAILABLE',
    premium: raw.isPremiumDomain ?? false,
    buyMicroUsd: usdToMicroUsd(raw.domainPrice),
    renewMicroUsd: usdToMicroUsd(raw.renewPrice),
  });
  return {
    exact: parsed.exactMatch ? offer(parsed.exactMatch) : null,
    similar: parsed.availableDomains.map(offer),
  };
}

// ── Owned domains (GET /v2/domains) ──────────────────────────────────────────────────────────────────────────────

const ownedDomainSchema = z.object({
  id: z.string(),
  domain: z.string(),
  status: z.string(),
  forwardTo: z.string().nullish(),
  // On a Google domain, the Workspace admin mailbox: Zapmail tags that same mailbox "Admin" (checked 7 Dec 2026).
  dmarcEmail: z.string().nullish(),
  assignedMailboxesCount: z.union([z.string(), z.number()]).optional(),
  tags: z.array(z.object({ id: z.string().optional(), name: z.string().optional() })).default([]),
});

const ownedListSchema = z.object({
  totalPages: z.number().optional(),
  nextPage: z.number().optional(),
  domains: z.array(ownedDomainSchema).default([]),
});

export type OwnedDomain = {
  id: string;
  name: string;
  status: string;
  forwardTo: string | null;
  dmarcEmail: string | null;
  assignedMailboxes: number;
  tagNames: string[];
};

export function parseOwnedDomains(data: unknown): { domains: OwnedDomain[]; totalPages: number } {
  const parsed = ownedListSchema.parse(data);
  return {
    totalPages: parsed.totalPages ?? 1,
    domains: parsed.domains.map((raw) => ({
      id: raw.id,
      name: raw.domain.toLowerCase(),
      status: raw.status,
      forwardTo: raw.forwardTo ?? null,
      dmarcEmail: raw.dmarcEmail?.toLowerCase() ?? null,
      // Counts arrive as strings ("4"); an unreadable one counts as none rather than failing the list.
      assignedMailboxes: Number(raw.assignedMailboxesCount ?? 0) || 0,
      tagNames: raw.tags.map((tag) => tag.name ?? '').filter(Boolean),
    })),
  };
}

// ── Mailboxes (POST /v2/mailboxes, GET /v2/mailboxes/list) ───────────────────────────────────────────────────────

export const MAILBOX_USERNAME_PATTERN = /^[a-z0-9]+([._-][a-z0-9]+)*$/;

export type NewMailbox = { username: string; firstName: string; lastName: string; domainName: string };

/** The create body: domain ids as keys, each with its inboxes. Usernames are checked before anything is sent. */
export function createMailboxesBody(byDomainId: Record<string, NewMailbox[]>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const [domainId, boxes] of Object.entries(byDomainId)) {
    if (!boxes.length) throw new Error(`no mailboxes for domain ${domainId}`);
    body[domainId] = boxes.map((box) => {
      if (!MAILBOX_USERNAME_PATTERN.test(box.username)) throw new Error(`not a valid username: ${box.username}`);
      return {
        firstName: box.firstName,
        lastName: box.lastName,
        mailboxUsername: box.username,
        domainName: box.domainName,
      };
    });
  }
  return body;
}

export const createdIdsSchema = z.array(z.string());

const listedMailboxSchema = z.object({
  id: z.string(),
  username: z.string().optional(),
  email: z.string().optional(),
  firstName: z.string().nullish(),
  lastName: z.string().nullish(),
  status: z.string(),
  password: z.string().nullish(),
  appPassword: z.string().nullish(),
  secret: z.string().nullish(),
  recoveryEmail: z.string().nullish(),
});

const mailboxListSchema = z.object({
  purchasedMailboxes: z.number().optional(),
  availableMailboxes: z.number().optional(),
  totalPages: z.number().optional(),
  msSubAdminDetails: z
    .array(z.object({ domainId: z.string(), email: z.string(), password: z.string(), secret: z.string().nullish() }))
    .default([]),
  domains: z.array(z.object({ domain: z.string(), mailboxes: z.array(listedMailboxSchema).default([]) })).default([]),
});

export type ListedMailbox = {
  id: string;
  email: string;
  domain: string;
  username: string;
  firstName: string;
  lastName: string;
  status: string;
  /** Sign-in secrets as Zapmail serves them; sealed by the caller, never logged, never returned by any API. */
  password: string | null;
  appPassword: string | null;
  totpSecret: string | null;
  recoveryEmail: string | null;
};

export type MailboxList = {
  purchased: number;
  available: number;
  totalPages: number;
  mailboxes: ListedMailbox[];
  msAdmins: { domainId: string; email: string; password: string; totpSecret: string | null }[];
};

export function parseMailboxList(data: unknown): MailboxList {
  const parsed = mailboxListSchema.parse(data);
  const mailboxes: ListedMailbox[] = [];
  for (const dom of parsed.domains) {
    for (const raw of dom.mailboxes) {
      // Some replies carry the full address, others only the local part; both forms are seen in the wild.
      const email = raw.email ?? (raw.username ? `${raw.username}@${dom.domain}` : '');
      if (!email) continue;
      mailboxes.push({
        id: raw.id,
        email: email.toLowerCase(),
        domain: dom.domain.toLowerCase(),
        username: raw.username ?? email.split('@')[0] ?? '',
        firstName: raw.firstName ?? '',
        lastName: raw.lastName ?? '',
        status: raw.status,
        password: raw.password ?? null,
        appPassword: raw.appPassword ?? null,
        totpSecret: raw.secret ?? null,
        recoveryEmail: raw.recoveryEmail ?? null,
      });
    }
  }
  return {
    purchased: parsed.purchasedMailboxes ?? 0,
    available: parsed.availableMailboxes ?? 0,
    totalPages: parsed.totalPages ?? 1,
    mailboxes,
    msAdmins: parsed.msSubAdminDetails.map((admin) => ({
      domainId: admin.domainId,
      email: admin.email.toLowerCase(),
      password: admin.password,
      totpSecret: admin.secret ?? null,
    })),
  };
}

// ── Money (POST /v2/domains/buy, GET /v2/wallet/balance, POST /v2/wallet/buy-addon-mailboxes) ────────────────────

const purchaseSchema = z.object({ message: z.string().optional(), paymentLink: z.string().optional() });

/** A purchase reply. With the wallet a link should not be needed; one coming back anyway is surfaced, not followed. */
export function parsePurchase(json: unknown): { message: string; paymentLink: string | null } {
  const parsed = purchaseSchema.parse(json ?? {});
  return { message: parsed.message ?? '', paymentLink: parsed.paymentLink ?? null };
}

/**
 * The wallet reply's shape is undocumented, so every form seen or plausible is read: a number of dollars, or an
 * object naming balance/walletBalance in dollars. Anything else reads as "unknown", never as zero.
 */
export function parseWalletBalance(data: unknown): number | null {
  if (typeof data === 'number' && Number.isFinite(data)) return Math.round(data * 1_000_000);
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    for (const key of ['walletBalance', 'balance', 'amount']) {
      const value = record[key];
      if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value * 1_000_000);
      if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)) return Math.round(Number(value) * 1_000_000);
    }
  }
  return null;
}
