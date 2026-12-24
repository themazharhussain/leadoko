import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { type SecretKey, secretKeyFromBase64 } from '../crypto/secrets.js';
import type { ErrorCode } from '../errors/error-codes.js';
import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import { type MailboxSecret, openMailboxSecret, sealMailboxSecret } from '../mailboxes/mailbox-secret.js';
import { holdsLease } from '../queues/lease.js';
import type { SendingMailbox } from './adapters/adapter.js';
import { SEND_LEASE_TTL_MS } from './limits.js';
import type { MailboxOperation } from './mailbox-error.schema.js';
import { SendFailure } from './send-errors.js';

// What the sender does to the mailbox record around a send: take its lease, open and store its login, and mark it
// when the provider stops accepting that login. Only the sender uses this.

export type LeasedMailbox = SendingMailbox & {
  workspaceId: string;
  status: MailboxStatus;
  grantId?: string;
  authFailingSince?: Date;
  secretSealed?: string;
  // Where reading got to (docs/sending.md, Markers).
  sync?: Partial<PrismaJson.SyncMarker>;
  // When the mailbox was connected (the record's createdAt): a folder's first read starts here.
  connectedAt?: Date;
};

type MailboxRef = { workspaceId: string; mailboxId: string };

// Statuses in which a mailbox must not send anything: its login or its health stopped it.
const STOPPED = new Set<MailboxStatus>(['reconnect', 'paused']);

/** The mailbox's lease is held by another engine; the job waits and tries again. */
export class LeaseUnavailableError extends Error {}

@Injectable()
export class SenderMailboxesService {
  private readonly secretKey: SecretKey;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
  }

  /**
   * Takes or renews this engine's lease on the mailbox (CLAUDE.md, System Shape). Null when the mailbox is gone;
   * throws LeaseUnavailableError when another engine holds it, so the send is refused.
   */
  async lease(ref: MailboxRef, node: string, now = new Date()): Promise<LeasedMailbox | null> {
    const where = { id: ref.mailboxId, workspaceId: ref.workspaceId };
    const [leased] = await this.db.mailbox.updateManyAndReturn({
      // Free, expired, or already ours.
      where: { ...where, OR: [{ leaseNode: null }, { leaseUntil: { lte: now } }, { leaseNode: node }] },
      data: { leaseNode: node, leaseUntil: new Date(now.getTime() + SEND_LEASE_TTL_MS) },
      omit: { secretSealed: false },
    });
    if (!leased) {
      if ((await this.db.mailbox.findFirst({ where, select: { id: true } })) === null) return null;
      throw new LeaseUnavailableError('Mailbox lease is held by another engine');
    }
    // The last check before any provider call: a send without our live lease is refused.
    if (!holdsLease(leased, node, now)) {
      throw new LeaseUnavailableError('Mailbox lease was not taken');
    }
    return {
      id: leased.id,
      workspaceId: leased.workspaceId,
      address: leased.address,
      provider: leased.provider as LeasedMailbox['provider'],
      auth: leased.auth as LeasedMailbox['auth'],
      server: leased.server ?? undefined,
      status: leased.status as MailboxStatus,
      grantId: leased.grantId ?? undefined,
      authFailingSince: leased.authFailingSince ?? undefined,
      secretSealed: leased.secretSealed ?? undefined,
      sync: leased.sync,
      connectedAt: leased.createdAt,
      tenantId: await this.tenantFor(leased),
    };
  }

  isStopped(mailbox: LeasedMailbox): boolean {
    return STOPPED.has(mailbox.status);
  }

  /** Opens the sealed login. Called only from inside an adapter, right before the call that needs it. */
  openSecret(mailbox: LeasedMailbox): MailboxSecret {
    if (!mailbox.secretSealed) throw new SendFailure('auth_failed', 'Mailbox has no stored login');
    return openMailboxSecret(mailbox.secretSealed, this.secretKey);
  }

  async saveSecret(mailbox: LeasedMailbox, secret: MailboxSecret): Promise<void> {
    const sealed = sealMailboxSecret(secret, this.secretKey);
    await this.db.mailbox.updateMany({
      where: { id: mailbox.id, workspaceId: mailbox.workspaceId },
      data: { secretSealed: sealed },
    });
    // The rest of this job opens the login it just stored, not the one it leased with.
    mailbox.secretSealed = sealed;
  }

  /** The login as stored now. Another job may have replaced it (a rotated Microsoft refresh token) since the lease. */
  async reloadSecret(mailbox: LeasedMailbox): Promise<MailboxSecret> {
    const stored = await this.db.mailbox.findFirst({
      where: { id: mailbox.id, workspaceId: mailbox.workspaceId },
      omit: { secretSealed: false },
    });
    mailbox.secretSealed = stored?.secretSealed ?? undefined;
    return this.openSecret(mailbox);
  }

  /**
   * The provider refused the login. An inbox with its own login shows "reconnect" (docs/sending.md). A company-grant
   * inbox has nothing to reconnect, so it is paused and the hourly grant check resumes it once the grant works.
   */
  /** When the mailbox may send again after a "slow down", or null when it is not cooling down. */
  async coolingUntil(ref: MailboxRef, now = new Date()): Promise<Date | null> {
    const found = await this.db.mailbox.findFirst({
      where: { id: ref.mailboxId, workspaceId: ref.workspaceId },
      select: { sendCoolingUntil: true },
    });
    const until = found?.sendCoolingUntil;
    return until && until > now ? until : null;
  }

  /** Holds every send from the mailbox until `until`; a later "slow down" only ever pushes it later. */
  async coolDown(mailbox: LeasedMailbox, until: Date): Promise<void> {
    await this.db.mailbox.updateMany({
      where: {
        id: mailbox.id,
        workspaceId: mailbox.workspaceId,
        OR: [{ sendCoolingUntil: null }, { sendCoolingUntil: { lt: until } }],
      },
      data: { sendCoolingUntil: until },
    });
  }

  async markAuthFailed(mailbox: LeasedMailbox, now = new Date()): Promise<void> {
    await this.db.mailbox.updateMany({
      where: { id: mailbox.id, workspaceId: mailbox.workspaceId },
      data: { status: mailbox.grantId ? 'paused' : 'reconnect', authFailingSince: mailbox.authFailingSince ?? now },
    });
  }

  async recordError(mailbox: LeasedMailbox, failure: SendFailure, outboundKey: string, now = new Date()) {
    await this.db.mailboxError.create({
      data: {
        workspaceId: mailbox.workspaceId,
        mailboxId: mailbox.id,
        operation: 'send',
        code: failure.code,
        kind: failure.kind,
        serverText: failure.serverText,
        outboundKey,
        at: now,
      },
    });
  }

  /**
   * Moves the read marker, and renews the lease while at it. Only while this engine still holds the lease: false
   * means another engine took the mailbox, and this run must stop without writing.
   */
  async saveMarker(mailbox: LeasedMailbox, node: string, patch: Partial<PrismaJson.SyncMarker>, now = new Date()) {
    // One statement: the marker keys and the lease renewal change together, and only while the lease is still ours.
    // JSON.stringify drops keys set to undefined and writes dates as ISO strings, as everywhere in jsonb.
    const marker = JSON.stringify({ ...patch, lastSyncedAt: now });
    const until = new Date(now.getTime() + SEND_LEASE_TTL_MS);
    const changed = await this.db.$executeRaw`UPDATE "mailboxes"
      SET "sync" = COALESCE("sync", '{}'::jsonb) || ${marker}::jsonb, "leaseUntil" = ${until}, "updatedAt" = now()
      WHERE "id" = ${mailbox.id}::uuid AND "workspaceId" = ${mailbox.workspaceId}::uuid
        AND "leaseNode" = ${node} AND "leaseUntil" > ${now}`;
    return changed === 1;
  }

  /** A failed check for new mail, in the provider's own words. `code` is MAILBOX_AUTH_FAILED or MAILBOX_READ_FAILED. */
  async recordReadError(mailbox: LeasedMailbox, failure: SendFailure, code: ErrorCode, now = new Date()) {
    await this.recordProviderError(mailbox, failure, code, 'read', now);
  }

  /** Any failed provider call that is not a send, in the provider's own words, under the operation it belongs to. */
  async recordProviderError(
    mailbox: LeasedMailbox,
    failure: SendFailure,
    code: ErrorCode,
    operation: Exclude<MailboxOperation, 'send'>,
    now = new Date()
  ) {
    await this.db.mailboxError.create({
      data: {
        workspaceId: mailbox.workspaceId,
        mailboxId: mailbox.id,
        operation,
        code,
        kind: failure.kind,
        serverText: failure.serverText,
        at: now,
      },
    });
  }

  private async tenantFor(mailbox: { grantId: string | null; workspaceId: string; provider: string }) {
    if (!mailbox.grantId || mailbox.provider !== 'microsoft') return undefined;
    const grant = await this.db.mailboxGrant.findFirst({
      where: { id: mailbox.grantId, workspaceId: mailbox.workspaceId },
      select: { tenantId: true },
    });
    return grant?.tenantId ?? undefined;
  }
}
