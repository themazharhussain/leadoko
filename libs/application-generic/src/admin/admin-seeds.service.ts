import { DB, type Db, type MailboxGrant, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { googleDelegation, microsoftApp } from '../mailboxes/connect-methods.js';
import { checkWorkspaceMailbox, DELEGATION_SCOPES, listWorkspaceUsers } from '../mailboxes/google/google-workspace.js';
import { GrantsService } from '../mailboxes/grants/grants.service.js';
import { OAuthStateStore } from '../mailboxes/grants/oauth-state.js';
import { MailboxesService, type ServerConnectInput } from '../mailboxes/mailboxes.service.js';
import { orgAdminSignInUrl } from '../mailboxes/microsoft/microsoft-org-admin.js';
import { createPkce, signInUrl } from '../mailboxes/microsoft/microsoft-signin.js';

// Connecting our own Google seed inboxes from the admin CRM (docs/admin.md, Seed accounts). Seeds are Leadoko's own,
// so this is super-admin only and never touches a customer's workspace: all seeds live in one Leadoko-owned
// workspace. No password, app password or browser sign-in is used; the service account reaches each mailbox through
// domain-wide delegation. Microsoft seeds need OAuth and are not handled here yet.

/** The one Leadoko-owned workspace that holds every seed inbox. */
const SEED_WORKSPACE_NAME = 'Leadoko seed network';

export type SeedUser = { address: string; name: string };
export type SeedConnectResult = { address: string; result: 'connected' | 'failed'; reason?: string };
export type SeedRow = { id: string; address: string; provider: string; status: string; domain: string };
/** What a super admin needs to authorise the service account in Google Admin; clientId is null when delegation is off. */
export type SeedSetup = { clientId: string | null; scopes: string };

@Injectable()
export class AdminSeedsService {
  private readonly logger = new Logger(AdminSeedsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly mailboxesService: MailboxesService,
    private readonly grantsService: GrantsService,
    private readonly states: OAuthStateStore,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** What to paste into Google Admin's domain-wide delegation, so the UI can guide the super admin. */
  setup(): SeedSetup {
    return { clientId: googleDelegation(this.config)?.clientId ?? null, scopes: DELEGATION_SCOPES.join(',') };
  }

  /** The current seed inboxes, newest first. */
  async list(): Promise<SeedRow[]> {
    const seeds = await acrossWorkspaces('admin reads every seed inbox', () =>
      this.db.mailbox.findMany({
        where: { kind: 'seed' },
        select: { id: true, address: true, provider: true, status: true },
        orderBy: { createdAt: 'desc' },
        take: 500,
      })
    );
    return seeds.map((seed) => ({
      id: seed.id,
      address: seed.address,
      provider: seed.provider,
      status: seed.status,
      domain: seed.address.split('@')[1] ?? '',
    }));
  }

  /** Pauses or resumes one seed. A paused seed is skipped by warm-up (status 'paused'); the customerPause marker stops
   * the grant and login health checks quietly turning it back on, so it stays off until a person resumes it. */
  async setPaused(seedId: string, paused: boolean): Promise<void> {
    const seed = await acrossWorkspaces('admin pauses one of our own seeds', () =>
      this.db.mailbox.findFirst({ where: { id: seedId, kind: 'seed' }, select: { id: true, workspaceId: true } })
    );
    if (!seed) throw new AppError('NOT_FOUND');
    await this.db.mailbox.updateMany({
      where: { id: seed.id, workspaceId: seed.workspaceId },
      data: paused
        ? { status: 'paused', customerPause: { at: new Date(), status: 'ready' } }
        : { status: 'ready', customerPause: Prisma.DbNull },
    });
    this.logger.log({ seedId, paused }, 'Admin set a seed paused state');
  }

  /** Disconnects one seed: the record and its sealed sign-in are deleted at once, through the same path a customer uses. */
  async disconnect(seedId: string, userId: string, requestId?: string): Promise<void> {
    const seed = await acrossWorkspaces('admin removes one of our own seeds', () =>
      this.db.mailbox.findFirst({ where: { id: seedId, kind: 'seed' }, select: { id: true, workspaceId: true } })
    );
    if (!seed) throw new AppError('NOT_FOUND');
    await this.mailboxesService.disconnect({ id: seed.workspaceId, role: 'owner' }, userId, seed.id, requestId);
    this.logger.log({ seedId }, 'Admin disconnected a seed');
  }

  /** The Google mailboxes on a domain we could add as seeds: the directory, minus the ones already connected. */
  async available(domain: string, adminEmail: string): Promise<SeedUser[]> {
    const keyFile = this.requireDelegation();
    let users: { address: string; name?: string }[];
    try {
      users = await listWorkspaceUsers(keyFile, adminEmail.toLowerCase(), domain.toLowerCase());
    } catch (error) {
      this.logger.warn({ domain, err: error }, 'Could not read the seed domain directory');
      throw new AppError(
        'GRANT_NOT_APPROVED',
        `Could not read ${domain}. Check the admin email is a super admin and the service account is authorised.`
      );
    }
    const already = new Set(
      (
        await acrossWorkspaces('admin checks which seeds already exist', () =>
          this.db.mailbox.findMany({
            where: { address: { in: users.map((u) => u.address) } },
            select: { address: true },
          })
        )
      ).map((m) => m.address)
    );
    return users.filter((u) => !already.has(u.address)).map((u) => ({ address: u.address, name: u.name ?? '' }));
  }

  /** Connects the given Google addresses as seeds through delegation. Each is tested against Gmail first. */
  async connect(domain: string, adminEmail: string, addresses: string[]): Promise<SeedConnectResult[]> {
    const keyFile = this.requireDelegation();
    const lower = domain.toLowerCase();
    const workspace = await this.ensureSeedWorkspace();
    const grant = await this.ensureGrant(workspace.id, lower, adminEmail.trim().toLowerCase());
    const results: SeedConnectResult[] = [];

    for (const raw of addresses) {
      const address = raw.trim().toLowerCase();
      if (!address.endsWith(`@${lower}`)) {
        results.push({ address, result: 'failed', reason: `Not on ${lower}.` });
        continue;
      }
      try {
        await checkWorkspaceMailbox(keyFile, address);
        const summary = await this.mailboxesService.connectThroughGrant({
          workspace,
          userId: 'admin-seeds',
          address,
          provider: 'google',
          grantId: grant.id,
        });
        // markAsSeed pins the workspace, which the tenancy guard requires; a bare id update is refused.
        await this.mailboxesService.markAsSeed(workspace, summary.id);
        results.push({ address, result: 'connected' });
      } catch (error) {
        results.push({ address, result: 'failed', reason: reasonOf(error) });
      }
    }
    this.logger.log(
      { domain: lower, connected: results.filter((r) => r.result === 'connected').length },
      'Admin connected seed inboxes'
    );
    return results;
  }

  /** One Google seed inbox with an app password, tested against Gmail first (mirrors the customer single connect). */
  async connectAppPassword(
    userId: string,
    input: { address: string; appPassword: string; displayName?: string }
  ): Promise<SeedConnectResult> {
    const workspace = await this.ensureSeedWorkspace();
    const summary = await this.mailboxesService.connectAppPassword(workspace, userId, input);
    await this.mailboxesService.markAsSeed(workspace, summary.id);
    return { address: summary.address, result: 'connected' };
  }

  /** One seed inbox on any other IMAP/SMTP server, both logins tested first (mirrors the customer single connect). */
  async connectServer(userId: string, input: ServerConnectInput): Promise<SeedConnectResult> {
    const workspace = await this.ensureSeedWorkspace();
    const summary = await this.mailboxesService.connectServer(workspace, userId, input);
    await this.mailboxesService.markAsSeed(workspace, summary.id);
    return { address: summary.address, result: 'connected' };
  }

  /** "Sign in with Microsoft" for one seed inbox: the state carries the seed flag so the callback marks it a seed. */
  async startMicrosoftSignIn(userId: string): Promise<string> {
    const app = this.requireMicrosoft();
    const workspace = await this.ensureSeedWorkspace();
    const { verifier, challenge } = createPkce();
    const state = await this.states.create({
      purpose: 'microsoft_signin',
      userId,
      workspaceId: workspace.id,
      verifier,
      seed: true,
    });
    return signInUrl(app, state, challenge);
  }

  /** Start a Microsoft whole-company seed connection: creates the pending grant on the seed workspace. */
  async createMicrosoftGrant(userId: string, domain: string, requestId?: string) {
    const workspace = await this.ensureSeedWorkspace();
    return this.grantsService.create(workspace, userId, { provider: 'microsoft', domain }, requestId);
  }

  /** The link a Global Administrator opens to sign in and approve for the seed tenant; returns to our callback. */
  async startMicrosoftConsent(userId: string, grantId: string): Promise<string> {
    const app = this.requireMicrosoft();
    const workspace = await this.ensureSeedWorkspace();
    const grant = await this.grantsService.get(workspace, grantId);
    if (grant.provider !== 'microsoft') throw new AppError('NOT_FOUND');
    const pkce = createPkce();
    const state = await this.states.create({
      purpose: 'microsoft_org_admin',
      userId,
      workspaceId: workspace.id,
      grantId: grant.id,
      verifier: pkce.verifier,
      seed: true,
    });
    return orgAdminSignInUrl(app, state, pkce.challenge);
  }

  /** The staff on a seed grant's domain, to pick inboxes from. */
  async grantUsers(grantId: string) {
    const workspace = await this.ensureSeedWorkspace();
    return this.grantsService.listUsers(workspace, grantId);
  }

  /** Connects picked inboxes through a seed grant, then marks each connected one a seed. */
  async connectGrantUsers(
    userId: string,
    grantId: string,
    addresses: string[],
    requestId?: string
  ): Promise<SeedConnectResult[]> {
    const workspace = await this.ensureSeedWorkspace();
    const results = await this.grantsService.connectUsers(workspace, userId, grantId, addresses, requestId);
    const out: SeedConnectResult[] = [];
    for (const result of results) {
      if (result.result === 'connected' && result.mailbox) {
        await this.mailboxesService.markAsSeed(workspace, result.mailbox.id);
        out.push({ address: result.address, result: 'connected' });
      } else {
        out.push({ address: result.address, result: 'failed', reason: result.reason });
      }
    }
    return out;
  }

  private requireMicrosoft() {
    const app = microsoftApp(this.config);
    if (!app) throw new AppError('NOT_FOUND', 'Microsoft connect is not configured on this server.');
    return app;
  }

  private requireDelegation(): string {
    const delegation = googleDelegation(this.config);
    if (!delegation) throw new AppError('NOT_FOUND', 'Google delegation is not configured on this server.');
    return delegation.keyFile;
  }

  private async ensureSeedWorkspace(): Promise<{ id: string; role: 'owner' }> {
    const existing = await acrossWorkspaces('admin finds the seed workspace', () =>
      this.db.workspace.findFirst({ where: { name: SEED_WORKSPACE_NAME }, select: { id: true } })
    );
    const id =
      existing?.id ??
      (await this.db.workspace.create({ data: { name: SEED_WORKSPACE_NAME, createdBy: 'admin-seeds', system: true } }))
        .id;
    return { id, role: 'owner' };
  }

  // The admin email is stored on the grant because the hourly grant health check impersonates it to read the domain's
  // directory; without it the Google delegation call is refused (unauthorized_client) and the seeds get paused.
  private async ensureGrant(workspaceId: string, domain: string, adminEmail: string): Promise<MailboxGrant> {
    const existing = await this.db.mailboxGrant.findFirst({ where: { workspaceId, provider: 'google', domain } });
    if (existing) {
      if (existing.adminEmail !== adminEmail) {
        await this.db.mailboxGrant.updateMany({ where: { id: existing.id, workspaceId }, data: { adminEmail } });
      }
      return { ...existing, adminEmail };
    }
    return this.db.mailboxGrant.create({
      data: {
        workspaceId,
        provider: 'google',
        domain,
        adminEmail,
        status: 'active',
        createdBy: 'admin-seeds',
        provedAt: new Date(),
      },
    });
  }
}

function reasonOf(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return error instanceof Error ? error.message.slice(0, 160) : 'unknown';
}
