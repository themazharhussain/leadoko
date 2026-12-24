import { DB, type Db, isUniqueViolation, mergeJson, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { type SecretKey, secretKeyFromBase64 } from '../crypto/secrets.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { type Page, pageQuery, toPage } from '../http/paging.js';
import { cleanDisplayName } from '../text/display-name.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { DomainsService } from './domains/domains.service.js';
import { normalizeAppPassword, verifyGmailAppPassword } from './google/app-password.js';
import { PRESETS, type PresetName } from './imap/mail-servers.js';
import { type CustomServer, customSettings, fromMailServer, toMailServer } from './imap/server-input.js';
import { verifyMailLogin } from './imap/verify-login.js';
import {
  type MAILBOX_AUTH,
  MAILBOX_KINDS,
  type MAILBOX_PROVIDERS,
  type MailboxStatus,
  type MailServer,
} from './mailbox.schema.js';
import { type MailboxSecret, sealMailboxSecret } from './mailbox-secret.js';
import {
  type MailboxListQuery,
  type MailboxRow,
  type MailboxSummary,
  mailboxFilter,
  toMailboxSummary,
} from './mailbox-summary.js';
import { MailboxUsageService } from './mailbox-usage.service.js';
import { detectMailHost, detectProvider } from './provider-detect.js';
import { restoredStatus } from './restored-status.js';

export type ServerConnectInput = {
  address: string;
  password: string;
  displayName?: string;
  // A known provider picked on the connect screen, used when the address does not tell us.
  preset?: PresetName;
  server?: CustomServer;
  // Only when the SMTP login uses a different password from IMAP.
  smtpPassword?: string;
};

type SaveInput = {
  workspace: ActiveWorkspace;
  userId: string;
  address: string;
  provider: (typeof MAILBOX_PROVIDERS)[number];
  auth: (typeof MAILBOX_AUTH)[number];
  secret?: MailboxSecret;
  server?: MailServer;
  grantId?: string;
  displayName?: string;
  requestId?: string;
};

@Injectable()
export class MailboxesService {
  private readonly logger = new Logger(MailboxesService.name);
  private readonly secretKey: SecretKey;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly domains: DomainsService,
    private readonly usage: MailboxUsageService,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
  }

  async list(
    workspace: ActiveWorkspace,
    query: MailboxListQuery
  ): Promise<Page<MailboxSummary> & { counts: Record<string, number> }> {
    const { where, orderBy, take } = pageQuery(query);
    const mailboxes = await this.db.mailbox.findMany({
      where: { ...mailboxFilter(query), ...where, workspaceId: workspace.id },
      orderBy,
      take,
    });
    const usage = await this.usage.usageFor(workspace.id, mailboxes.slice(0, query.limit));
    const page = toPage(mailboxes, query, (mailbox) => toMailboxSummary(mailbox, usage.get(mailbox.id)));
    return { ...page, counts: await this.counts(workspace) };
  }

  // One number per filter pill, and "all" feeds the plan's "n of N linked". A workspace holds tens of inboxes, so
  // five counts cost nothing.
  private async counts(workspace: ActiveWorkspace): Promise<Record<string, number>> {
    const of = (status?: MailboxStatus) =>
      this.db.mailbox.count({ where: { workspaceId: workspace.id, kind: 'client', ...(status ? { status } : {}) } });
    const [all, ready, warming, reconnect, paused] = await Promise.all([
      of(),
      of('ready'),
      of('warming'),
      of('reconnect'),
      of('paused'),
    ]);
    return { all, ready, warming, reconnect, paused };
  }

  /** Google app password: checked against Gmail's own servers before anything is stored. */
  async connectAppPassword(
    workspace: ActiveWorkspace,
    userId: string,
    input: { address: string; appPassword: string; displayName?: string },
    requestId?: string
  ): Promise<MailboxSummary> {
    const address = input.address.toLowerCase();
    const provider = await detectProvider(address);
    if (provider === 'microsoft') {
      throw new AppError('MAILBOX_PROVIDER_UNSUPPORTED', 'Microsoft inboxes connect with "Sign in with Microsoft".');
    }
    if (provider !== 'google') {
      throw new AppError(
        'MAILBOX_PROVIDER_UNSUPPORTED',
        'This is not a Google inbox. Connect it under Other providers.'
      );
    }

    const password = normalizeAppPassword(input.appPassword);
    if (!password) throw new AppError('MAILBOX_NOT_APP_PASSWORD');
    await verifyGmailAppPassword(address, password);

    return this.save({
      workspace,
      userId,
      address,
      provider: 'google',
      auth: 'app_password',
      secret: { kind: 'app_password', password },
      displayName: input.displayName,
      requestId,
    });
  }

  /** Puts a new app password on an existing inbox, after the same live check. History and warm-up are kept. */
  async reconnectAppPassword(
    workspace: ActiveWorkspace,
    userId: string,
    mailboxId: string,
    appPassword: string,
    requestId?: string
  ): Promise<MailboxSummary> {
    const mailbox = await this.findOwned(workspace, mailboxId);
    if (mailbox.auth !== 'app_password') throw new AppError('NOT_FOUND');
    return this.connectAppPassword(workspace, userId, { address: mailbox.address, appPassword }, requestId);
  }

  /** Any other provider over IMAP and SMTP (Zoho, Namecheap, Yahoo, custom servers): both logins tested first. */
  async connectServer(
    workspace: ActiveWorkspace,
    userId: string,
    input: ServerConnectInput,
    requestId?: string
  ): Promise<MailboxSummary> {
    const address = input.address.toLowerCase();
    const detected = await detectMailHost(address);
    if (detected.provider === 'google') {
      throw new AppError('MAILBOX_PROVIDER_UNSUPPORTED', 'Google inboxes connect with a Google app password.');
    }
    if (detected.provider === 'microsoft') {
      throw new AppError('MAILBOX_PROVIDER_UNSUPPORTED', 'Microsoft inboxes connect with "Sign in with Microsoft".');
    }

    // Typed settings win. Otherwise the domain's own mail servers beat the button pressed: they know the Zoho region.
    const preset = input.server ? undefined : (detected.preset ?? input.preset);
    const settings = input.server ? customSettings(input.server) : preset ? PRESETS[preset] : undefined;
    if (!settings) throw new AppError('MAILBOX_SERVER_SETTINGS_NEEDED');

    const username = input.server?.username?.trim() || address;
    const smtpUsername = input.server?.smtpUsername?.trim() || username;
    const smtpPassword = input.smtpPassword || input.password;
    await verifyMailLogin(settings, {
      imapUser: username,
      imapPassword: input.password,
      smtpUser: smtpUsername,
      smtpPassword,
    });

    return this.save({
      workspace,
      userId,
      address,
      provider: 'imap',
      auth: 'password',
      secret: { kind: 'server_password', imapPassword: input.password, smtpPassword },
      server: toMailServer(settings, { username, smtpUsername }, preset),
      displayName: input.displayName,
      requestId,
    });
  }

  /** A new password on an existing other-provider inbox, tested against the server settings it already has. */
  async reconnectServer(
    workspace: ActiveWorkspace,
    userId: string,
    mailboxId: string,
    input: { password: string; smtpPassword?: string },
    requestId?: string
  ): Promise<MailboxSummary> {
    const mailbox = await this.findOwned(workspace, mailboxId);
    if (mailbox.auth !== 'password' || !mailbox.server) throw new AppError('NOT_FOUND');
    const server = mailbox.server;
    const smtpPassword = input.smtpPassword || input.password;
    await verifyMailLogin(fromMailServer(server), {
      imapUser: server.username,
      imapPassword: input.password,
      smtpUser: server.smtpUsername ?? server.username,
      smtpPassword,
    });
    return this.save({
      workspace,
      userId,
      address: mailbox.address,
      provider: 'imap',
      auth: 'password',
      secret: { kind: 'server_password', imapPassword: input.password, smtpPassword },
      server,
      requestId,
    });
  }

  /** The name people see on emails from this inbox; an empty one removes it. Owner or admin, checked by the route. */
  async rename(
    workspace: ActiveWorkspace,
    userId: string,
    mailboxId: string,
    name: string,
    requestId?: string
  ): Promise<MailboxSummary> {
    const displayName = name ? cleanDisplayName(name, 'person') : '';
    const [renamed] = await this.db.mailbox.updateManyAndReturn({
      where: { id: mailboxId, workspaceId: workspace.id, kind: 'client' },
      data: { displayName: displayName || null },
    });
    if (!renamed) throw new AppError('NOT_FOUND');
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'mailbox.renamed',
      targetId: mailboxId,
      details: { address: renamed.address },
      requestId,
    });
    return toMailboxSummary(renamed);
  }

  /** The address a reconnecting person must sign in as, or undefined for a new connect. */
  async addressFor(workspace: ActiveWorkspace, mailboxId: string): Promise<string> {
    return (await this.findOwned(workspace, mailboxId)).address;
  }

  /** Microsoft's own name for the person fills in a missing one; a name the customer already has is kept. */
  async connectMicrosoft(input: Omit<SaveInput, 'provider' | 'auth' | 'secret'> & { refreshToken: string }) {
    const { refreshToken, ...rest } = input;
    return this.save({
      ...rest,
      displayName: await this.nameToFill(input.workspace, input.address, input.displayName),
      provider: 'microsoft',
      auth: 'oauth',
      secret: { kind: 'microsoft_oauth', refreshToken },
    });
  }

  /**
   * Turns a just-connected inbox into one of our own seeds (docs/admin.md): a seed only receives, opens, replies and
   * rescues from spam for warm-up, and never sends campaigns, so it is ready the moment it connects.
   */
  async markAsSeed(workspace: ActiveWorkspace, mailboxId: string): Promise<void> {
    const updated = await this.db.mailbox.updateMany({
      where: { id: mailboxId, workspaceId: workspace.id },
      data: { kind: 'seed', status: 'ready' },
    });
    if (!updated.count) throw new AppError('NOT_FOUND');
  }

  /** A name from the company directory fills in a missing one; a name the customer already has is kept. */
  async connectThroughGrant(input: Omit<SaveInput, 'auth' | 'secret'>) {
    const displayName = await this.nameToFill(input.workspace, input.address, input.displayName);
    return this.save({ ...input, displayName, auth: 'delegation' });
  }

  // A name from Google or Microsoft is only used where the inbox has none yet, so it never overwrites the customer's.
  private async nameToFill(workspace: ActiveWorkspace, address: string, name: string | undefined) {
    if (!name) return undefined;
    const existing = await this.db.mailbox.findFirst({
      where: { address, workspaceId: workspace.id },
      select: { displayName: true },
    });
    return existing?.displayName ? undefined : name;
  }

  /** Disconnecting is a deletion: the record, and with it the sealed login, is gone in one write. */
  async disconnect(workspace: ActiveWorkspace, userId: string, mailboxId: string, requestId?: string) {
    const deleted = await this.db.mailbox.findFirst({
      where: { id: mailboxId, workspaceId: workspace.id },
      select: { address: true },
    });
    if (!deleted) throw new AppError('NOT_FOUND');
    const removed = await this.db.mailbox.deleteMany({ where: { id: mailboxId, workspaceId: workspace.id } });
    if (!removed.count) throw new AppError('NOT_FOUND');
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'mailbox.disconnected',
      targetId: mailboxId,
      details: { address: deleted.address },
      requestId,
    });
  }

  /**
   * Starts the 3-day placement test on an inbox already in use (warmup.md §3; libs/application-generic/src/warmup/plan/placement-test.ts).
   * One conditional update claims the inbox, so two clicks start one test; the daily planner sends its days.
   */
  async startPlacementTest(
    workspace: ActiveWorkspace,
    userId: string,
    mailboxId: string,
    requestId?: string
  ): Promise<MailboxSummary> {
    const now = new Date();
    const claim = { id: mailboxId, workspaceId: workspace.id, kind: 'client', status: 'connected' };
    // The test is written under the same condition first (harmless while the status is still 'connected'), then the
    // status flip claims the inbox, so of two clicks only one starts a test.
    await mergeJson(this.db, {
      table: 'mailboxes',
      column: 'warmup',
      set: { test: { startedAt: now, daysPlanned: 0 } },
      unset: ['plannedDay'],
      where: Prisma.sql`"id" = ${mailboxId}::uuid AND "workspaceId" = ${workspace.id}::uuid AND "kind" = 'client' AND "status" = 'connected'`,
    });
    const claimed = await this.db.mailbox.updateMany({ where: claim, data: { status: 'testing' } });
    const started = claimed.count
      ? await this.db.mailbox.findFirst({ where: { id: mailboxId, workspaceId: workspace.id } })
      : null;
    if (!started) {
      // Not found and not yours look the same; only an inbox that exists here explains why it cannot be tested.
      await this.findOwned(workspace, mailboxId);
      throw new AppError('MAILBOX_NOT_TESTABLE');
    }
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'mailbox.placement_test_started',
      targetId: mailboxId,
      details: { address: started.address },
      requestId,
    });
    return toMailboxSummary(started);
  }

  /**
   * Every grant mailbox follows its grant: paused when it stops working, back when it works again. One the customer
   * paused themselves stays paused until they start it again.
   */
  async setGrantMailboxesPaused(workspaceId: string, grantId: string, paused: boolean) {
    if (paused) {
      await this.db.mailbox.updateMany({
        where: { workspaceId, grantId, status: { not: 'paused' }, customerPause: { equals: Prisma.AnyNull } },
        data: { status: 'paused', authFailingSince: new Date() },
      });
      return;
    }
    // Each kind returns to its own place: a seed is ready again, a client inbox waits for warm-up.
    for (const kind of MAILBOX_KINDS) {
      await this.db.mailbox.updateMany({
        where: { workspaceId, grantId, kind, status: 'paused', customerPause: { equals: Prisma.AnyNull } },
        data: { status: restoredStatus(kind) },
      });
    }
    // The grant is the only login these mailboxes have, so a working grant means none of them is auth-failing —
    // including one that left 'paused' by another path and would otherwise keep the flag forever.
    await this.db.mailbox.updateMany({
      where: { workspaceId, grantId, authFailingSince: { not: null } },
      data: { authFailingSince: null },
    });
  }

  async removeGrantMailboxes(workspaceId: string, grantId: string): Promise<void> {
    await this.db.mailbox.deleteMany({ where: { workspaceId, grantId } });
  }

  async connectedAddresses(workspace: ActiveWorkspace, addresses: string[]): Promise<Set<string>> {
    const found = await this.db.mailbox.findMany({
      where: { workspaceId: workspace.id, address: { in: addresses } },
      select: { address: true },
    });
    return new Set(found.map((mailbox) => mailbox.address));
  }

  /** The one place a mailbox is created or updated, so every method gets the same rules (docs/connect.md). */
  private async save(input: SaveInput): Promise<MailboxSummary> {
    const displayName = input.displayName ? cleanDisplayName(input.displayName, 'person') : undefined;
    // Addresses are unique across all workspaces, so this lookup has to look across them.
    const existing = await acrossWorkspaces('an address can belong to one workspace only', () =>
      this.db.mailbox.findFirst({ where: { address: input.address }, select: { id: true, workspaceId: true } })
    );
    if (existing && existing.workspaceId !== input.workspace.id) {
      throw new AppError('MAILBOX_ALREADY_CONNECTED');
    }

    // Only fields with a value: an unset secret is removed below, never written as empty.
    const fields = {
      provider: input.provider,
      auth: input.auth,
      status: 'connected' as const,
      ...(input.secret ? { secretSealed: sealMailboxSecret(input.secret, this.secretKey) } : {}),
      ...(input.grantId ? { grantId: input.grantId } : {}),
      ...(input.server ? { server: input.server } : {}),
      ...(displayName ? { displayName } : {}),
    };

    try {
      const saved = existing
        ? (
            await this.db.mailbox.updateManyAndReturn({
              where: { id: existing.id, workspaceId: input.workspace.id },
              data: {
                ...fields,
                // Switching method (say app password to a company grant) drops what the old method kept.
                authFailingSince: null,
                ...(input.secret ? {} : { secretSealed: null }),
                ...(input.grantId ? {} : { grantId: null }),
                ...(input.server ? {} : { server: Prisma.DbNull }),
              },
            })
          )[0]
        : await this.db.mailbox.create({
            data: {
              ...fields,
              workspaceId: input.workspace.id,
              address: input.address,
              kind: 'client',
              connectedBy: input.userId,
            },
          });
      if (!saved) throw new AppError('NOT_FOUND');
      await this.attachDomain(input.workspace.id, saved);

      await this.audit.record({
        workspaceId: input.workspace.id,
        userId: input.userId,
        action: existing ? 'mailbox.reconnected' : 'mailbox.connected',
        targetId: saved.id,
        details: { address: input.address, method: input.auth },
        requestId: input.requestId,
      });
      return toMailboxSummary(saved);
    } catch (error) {
      // Two connects of the same address at the same moment: the unique index lets only one win.
      if (isUniqueViolation(error)) throw new AppError('MAILBOX_ALREADY_CONNECTED');
      throw error;
    }
  }

  // Links the mailbox to its sending domain, whose records are then checked. Never fails the connect itself:
  // a missing record check is shown on the domain, not as a failed connect.
  private async attachDomain(workspaceId: string, mailbox: MailboxRow) {
    try {
      const domainId = await this.domains.attachMailbox(
        workspaceId,
        mailbox.address,
        mailbox.provider as (typeof MAILBOX_PROVIDERS)[number]
      );
      if (domainId && domainId !== mailbox.domainId) {
        await this.db.mailbox.updateMany({ where: { id: mailbox.id, workspaceId }, data: { domainId } });
      }
    } catch (error) {
      this.logger.error({ err: error, mailboxId: mailbox.id }, 'Could not attach the sending domain');
    }
  }

  private async findOwned(workspace: ActiveWorkspace, mailboxId: string) {
    const mailbox = await this.db.mailbox.findFirst({ where: { id: mailboxId, workspaceId: workspace.id } });
    if (!mailbox) throw new AppError('NOT_FOUND');
    return mailbox;
  }
}
