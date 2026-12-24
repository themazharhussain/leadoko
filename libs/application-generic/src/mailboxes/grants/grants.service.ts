import { DB, type Db, type MailboxGrant } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { AppError } from '../../errors/error-codes.js';
import { containsText, type Page, type PageQuery, pageQuery, toPage } from '../../http/paging.js';
import { AuditService } from '../../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../../workspaces/workspaces.service.js';
import { googleDelegation, microsoftApp } from '../connect-methods.js';
import { hasProofRecord, proofRecordName, proofRecordValue } from '../domains/domain-proof.js';
import { checkWorkspaceMailbox, isWorkspaceSuperAdmin, listWorkspaceUsers } from '../google/google-workspace.js';
import { MAX_IMPORT_ROWS } from '../imports/mailbox-import.schema.js';
import type { MailboxSummary } from '../mailbox-summary.js';
import { MailboxesService } from '../mailboxes.service.js';
import { checkOrgMailbox, listOrgUsers, orgAccessToken, tenantForDomain } from '../microsoft/microsoft-org.js';
import { type OrgAdmin } from '../microsoft/microsoft-org-admin.js';
import { isSharedMailDomain, receivingHost } from '../provider-detect.js';
import { SignaturesService } from '../signatures/signatures.service.js';
import type { GrantProvider, GrantStatus } from './mailbox-grant.schema.js';

type GrantDoc = MailboxGrant;

export type GrantSummary = {
  id: string;
  provider: GrantProvider;
  domain: string;
  adminEmail?: string;
  status: string;
  lastError?: string;
  lastCheckedAt?: Date;
  // Google: the admin signed in with Google here, so no DNS record is needed.
  adminSignedIn: boolean;
  // What the customer adds to their DNS to prove they control the domain, unless the admin signs in instead.
  dnsRecord: { type: 'TXT'; name: string; value: string };
};

export type GrantListQuery = PageQuery & { search?: string; status?: GrantStatus };

export type PickResult = { address: string; result: 'connected' | 'failed'; reason?: string; mailbox?: MailboxSummary };

const DOMAIN = /^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/;

@Injectable()
export class GrantsService {
  private readonly logger = new Logger(GrantsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly mailboxes: MailboxesService,
    private readonly signatures: SignaturesService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async list(workspace: ActiveWorkspace, query: GrantListQuery): Promise<Page<GrantSummary>> {
    const { where, orderBy, take } = pageQuery(query);
    const grants = await this.db.mailboxGrant.findMany({
      where: {
        ...(query.search ? { domain: containsText(query.search) } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...where,
        workspaceId: workspace.id,
      },
      orderBy,
      take,
    });
    return toPage(grants, query, (grant) => this.toSummary(grant));
  }

  async get(workspace: ActiveWorkspace, grantId: string): Promise<GrantSummary> {
    return this.toSummary(await this.findOwned(workspace, grantId));
  }

  /** Starts a whole-company connect. Nothing works until the domain is proved and the admin has approved. */
  async create(
    workspace: ActiveWorkspace,
    userId: string,
    input: { provider: GrantProvider; domain: string; adminEmail?: string },
    requestId?: string
  ): Promise<GrantSummary> {
    this.requireEnabled(input.provider);
    const domain = companyDomain(input.domain);
    if (!DOMAIN.test(domain)) throw new AppError('VALIDATION_FAILED', 'Enter a domain like acme.com.');
    if (isSharedMailDomain(domain)) {
      throw new AppError(
        'GRANT_PERSONAL_DOMAIN',
        input.provider === 'microsoft'
          ? `${domain} is a personal Microsoft address, not a company. For one inbox, use Sign in with Microsoft.`
          : `${domain} is a personal Google address, not a company. For one inbox, use a Google app password.`
      );
    }
    const adminEmail = input.adminEmail?.trim().toLowerCase();
    if (input.provider === 'google' && !adminEmail?.endsWith(`@${domain}`)) {
      throw new AppError('VALIDATION_FAILED', `Enter a super admin's address on ${domain}.`);
    }
    if (input.provider === 'microsoft') await requireMicrosoftMail(domain);

    // A domain belongs to one workspace only, whoever asks first; looking that up means looking across them.
    const existing = await acrossWorkspaces('a company domain can belong to one workspace only', () =>
      this.db.mailboxGrant.findFirst({ where: { provider: input.provider, domain } })
    );
    if (existing) {
      if (existing.workspaceId !== workspace.id) throw new AppError('GRANT_DOMAIN_TAKEN');
      return this.toSummary(existing);
    }

    const grant = await this.db.mailboxGrant.create({
      data: {
        workspaceId: workspace.id,
        provider: input.provider,
        domain,
        adminEmail,
        status: 'pending',
        createdBy: userId,
      },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'grant.created',
      details: { domain },
      requestId,
    });
    return this.toSummary(grant);
  }

  /**
   * A Microsoft admin who can approve for the whole organisation just signed in (microsoft-org-admin.ts). Their
   * organisation is kept only when it is the one the domain belongs to; this, not the approval's address, is the proof.
   */
  async recordMicrosoftAdmin(workspace: ActiveWorkspace, userId: string, grantId: string, admin: OrgAdmin) {
    const grant = await this.findOwned(workspace, grantId);
    if ((await tenantForDomain(grant.domain)) !== admin.tenantId) {
      const error = new AppError('GRANT_WRONG_COMPANY');
      await this.markFailed(grant, error);
      throw error;
    }
    await this.db.mailboxGrant.updateMany({
      where: { id: grantId, workspaceId: workspace.id },
      data: { tenantId: admin.tenantId, adminEmail: admin.email, adminSignedInAt: new Date() },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'grant.admin_signed_in',
      targetId: grant.id,
      details: { domain: grant.domain, adminEmail: admin.email },
    });
  }

  /**
   * The approval that follows that sign-in. The tenant in its address is only compared with the one the sign-in
   * proved, never stored, so a typed-in `admin_consent=True&tenant=…` proves nothing.
   */
  async recordMicrosoftConsent(workspace: ActiveWorkspace, grantId: string, tenantId: string) {
    const grant = await this.findOwned(workspace, grantId);
    if (!grant.adminSignedInAt || !grant.tenantId) {
      throw new AppError('GRANT_NOT_APPROVED', undefined, 'an approval with no admin sign-in before it');
    }
    if (tenantId.toLowerCase() !== grant.tenantId) {
      const error = new AppError('GRANT_WRONG_COMPANY');
      await this.markFailed(grant, error);
      throw error;
    }
  }

  /**
   * A Google Workspace account just signed in with Google (docs/connect.md, Whole company): its domain is the one to
   * connect, so nothing is typed. With Leadoko already authorised in Google Admin, a super admin connects the
   * domain at once and anyone else is refused with nothing saved. Before that, Google cannot tell us who is an
   * admin: the sign-in is kept and checked the moment the customer says they have authorised.
   */
  async connectWithAdminSignIn(
    workspace: ActiveWorkspace,
    userId: string,
    admin: { email: string; domain: string },
    requestId?: string
  ): Promise<GrantSummary> {
    const keyFile = this.requireGoogle().keyFile;
    const existing = await acrossWorkspaces('a company domain can belong to one workspace only', () =>
      this.db.mailboxGrant.findFirst({ where: { provider: 'google', domain: admin.domain } })
    );
    if (existing && existing.workspaceId !== workspace.id) throw new AppError('GRANT_DOMAIN_TAKEN');

    const authorised = await this.superAdminOrNotAuthorised(keyFile, admin).catch(async (error: unknown) => {
      if (existing) await this.markFailed(existing, error);
      throw error;
    });
    const grant = existing ?? (await this.createGoogleGrant(workspace, userId, admin, requestId));
    await this.db.mailboxGrant.updateMany({
      where: { id: grant.id, workspaceId: workspace.id },
      data: { adminEmail: admin.email, adminSignedInAt: new Date(), lastError: null },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'grant.admin_signed_in',
      targetId: grant.id,
      details: { domain: admin.domain, adminEmail: admin.email },
      requestId,
    });
    return authorised ? this.check(workspace, userId, grant.id, requestId) : this.get(workspace, grant.id);
  }

  /** True for a super admin, false while Leadoko is not authorised yet; refuses anyone who is not a super admin. */
  private async superAdminOrNotAuthorised(keyFile: string, admin: { email: string; domain: string }) {
    try {
      if (await isWorkspaceSuperAdmin(keyFile, admin.email)) return true;
    } catch (error) {
      if (error instanceof AppError && error.code === 'GRANT_NOT_APPROVED') return false;
      throw error;
    }
    throw new AppError('GRANT_ADMIN_NOT_PROVED', `${admin.email} is not a super admin of ${admin.domain}.`);
  }

  private async createGoogleGrant(
    workspace: ActiveWorkspace,
    userId: string,
    admin: { email: string; domain: string },
    requestId?: string
  ): Promise<GrantDoc> {
    const created = await this.db.mailboxGrant.create({
      data: {
        workspaceId: workspace.id,
        provider: 'google',
        domain: admin.domain,
        adminEmail: admin.email,
        status: 'pending',
        createdBy: userId,
      },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'grant.created',
      details: { domain: admin.domain },
      requestId,
    });
    return created;
  }

  /** Proof first, then a real test of the approval. Only both together make a grant active. */
  async check(workspace: ActiveWorkspace, userId: string, grantId: string, requestId?: string) {
    const grant = await this.findOwned(workspace, grantId);
    const summary = this.toSummary(grant);

    try {
      await this.proveDomain(grant, summary.dnsRecord.value);
      await this.testApproval(grant);
    } catch (error) {
      await this.markFailed(grant, error);
      // Not a super admin after all: that sign-in proves nothing, so the app asks for another instead of showing it.
      if (error instanceof AppError && error.code === 'GRANT_ADMIN_NOT_PROVED') {
        await this.db.mailboxGrant.updateMany({
          where: { id: grant.id, workspaceId: grant.workspaceId },
          data: { adminSignedInAt: null },
        });
      }
      throw error;
    }

    const wasActive = grant.status === 'active';
    await this.db.mailboxGrant.updateMany({
      where: { id: grant.id, workspaceId: grant.workspaceId },
      data: { status: 'active', lastCheckedAt: new Date(), provedAt: grant.provedAt ?? new Date(), lastError: null },
    });
    await this.mailboxes.setGrantMailboxesPaused(grant.workspaceId, grant.id, false);
    if (!wasActive) {
      await this.audit.record({
        workspaceId: workspace.id,
        userId,
        action: 'grant.activated',
        targetId: grant.id,
        requestId,
      });
    }
    return this.get(workspace, grantId);
  }

  /** Staff on the proven domain, each marked if already connected here. */
  async listUsers(workspace: ActiveWorkspace, grantId: string) {
    const grant = await this.findActive(workspace, grantId);
    const users = await this.directory(grant);
    const connected = await this.mailboxes.connectedAddresses(
      workspace,
      users.map((user) => user.address)
    );
    return users.map((user) => ({ ...user, connected: connected.has(user.address) }));
  }

  /** Connects picked staff inboxes through the grant. Each one is tested; one failure does not stop the rest. */
  async connectUsers(
    workspace: ActiveWorkspace,
    userId: string,
    grantId: string,
    addresses: string[],
    requestId?: string
  ): Promise<PickResult[]> {
    if (addresses.length > MAX_IMPORT_ROWS) {
      throw new AppError('VALIDATION_FAILED', `Connect up to ${MAX_IMPORT_ROWS} inboxes at a time.`);
    }
    const grant = await this.findActive(workspace, grantId);
    const names = await this.directoryNames(grant);
    const results: PickResult[] = [];
    for (const raw of addresses) {
      const address = raw.trim().toLowerCase();
      results.push(await this.connectOne(workspace, userId, grant, address, requestId, names.get(address)));
    }
    return results;
  }

  /** Used by bulk import: the active grant that covers an address, if this workspace has one. */
  async activeGrantFor(workspace: ActiveWorkspace, address: string): Promise<GrantDoc | null> {
    const domain = address.split('@')[1] ?? '';
    return this.db.mailboxGrant.findFirst({ where: { workspaceId: workspace.id, domain, status: 'active' } });
  }

  async connectOne(
    workspace: ActiveWorkspace,
    userId: string,
    grant: GrantDoc,
    address: string,
    requestId?: string,
    displayName?: string
  ) {
    if (!address.endsWith(`@${grant.domain}`)) {
      return {
        address,
        result: 'failed' as const,
        reason: `Only addresses on ${grant.domain} can use this connection.`,
      };
    }
    try {
      await this.testMailbox(grant, address);
      const mailbox = await this.mailboxes.connectThroughGrant({
        workspace,
        userId,
        address,
        provider: grant.provider as GrantProvider,
        grantId: grant.id,
        displayName,
        requestId,
      });
      if (grant.provider === 'google') await this.signatures.importOnConnect(workspace.id, mailbox.id);
      return { address, result: 'connected' as const, mailbox };
    } catch (error) {
      return { address, result: 'failed' as const, reason: reasonOf(error) };
    }
  }

  async remove(workspace: ActiveWorkspace, userId: string, grantId: string, requestId?: string) {
    const grant = await this.findOwned(workspace, grantId);
    await this.db.mailboxGrant.deleteMany({ where: { id: grant.id, workspaceId: workspace.id } });
    // Its mailboxes have no login of their own; without the grant they can never work again, so they go too.
    await this.mailboxes.removeGrantMailboxes(workspace.id, grant.id);
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'grant.removed',
      details: { domain: grant.domain },
      requestId,
    });
  }

  /** The hourly check (docs/connect.md): a grant that stops working pauses its mailboxes; one that recovers resumes them. */
  async checkAll(): Promise<void> {
    const grants = await acrossWorkspaces('hourly check of every company grant', () =>
      this.db.mailboxGrant.findMany({ where: { status: { in: ['active', 'invalid'] } }, orderBy: { id: 'asc' } })
    );
    for (const grant of grants) {
      try {
        await this.testApproval(grant);
        if (grant.status !== 'active') this.logger.log({ grantId: grant.id }, 'Grant works again');
        await this.db.mailboxGrant.updateMany({
          where: { id: grant.id, workspaceId: grant.workspaceId },
          data: { status: 'active', lastCheckedAt: new Date(), lastError: null },
        });
        await this.mailboxes.setGrantMailboxesPaused(grant.workspaceId, grant.id, false);
      } catch (error) {
        this.logger.warn(
          {
            grantId: grant.id,
            reason: reasonOf(error),
            provider: error instanceof AppError ? error.detail : undefined,
          },
          'Grant check failed'
        );
        await this.markFailed(grant, error, 'invalid');
        await this.mailboxes.setGrantMailboxesPaused(grant.workspaceId, grant.id, true);
      }
    }
  }

  /**
   * A Google admin who signed in here proves the domain once the directory, read through the approval, says they are
   * a super admin; anyone else needs the DNS record. Either way only someone in control of the domain passes.
   */
  private async proveDomain(grant: GrantDoc, dnsValue: string): Promise<void> {
    if (grant.provider === 'google' && grant.adminSignedInAt && grant.adminEmail) {
      if (!(await isWorkspaceSuperAdmin(this.requireGoogle().keyFile, grant.adminEmail))) {
        throw new AppError('GRANT_ADMIN_NOT_PROVED', `${grant.adminEmail} is not a super admin of ${grant.domain}.`);
      }
      return;
    }
    // A Microsoft admin who signed in here for the organisation that owns the domain (recordMicrosoftAdmin).
    if (grant.provider === 'microsoft' && grant.tenantId && grant.adminSignedInAt) return;
    if (!(await hasProofRecord(grant.domain, dnsValue))) throw new AppError('GRANT_PROOF_MISSING');
    // Proved by DNS while someone else approved: the organisation is the one the domain belongs to.
    if (grant.provider === 'microsoft') {
      const tenantId = await tenantForDomain(grant.domain);
      if (!tenantId)
        throw new AppError('GRANT_NOT_APPROVED', undefined, `${grant.domain} is in no Microsoft organisation`);
      await this.db.mailboxGrant.updateMany({
        where: { id: grant.id, workspaceId: grant.workspaceId },
        data: { tenantId },
      });
      grant.tenantId = tenantId;
    }
  }

  private async testApproval(grant: GrantDoc): Promise<void> {
    if (grant.provider === 'google') {
      const google = this.requireGoogle();
      await listWorkspaceUsers(google.keyFile, grant.adminEmail ?? '', grant.domain);
      return;
    }
    if (!grant.tenantId) throw new AppError('GRANT_NOT_APPROVED');
    await orgAccessToken(this.requireMicrosoft(), grant.tenantId);
  }

  private async testMailbox(grant: GrantDoc, address: string): Promise<void> {
    if (grant.provider === 'google') return checkWorkspaceMailbox(this.requireGoogle().keyFile, address);
    const token = await orgAccessToken(this.requireMicrosoft(), grant.tenantId ?? '');
    return checkOrgMailbox(token, address);
  }

  // The person's name from the company directory, so the inbox signs its mail with it (docs/signature.md). A directory
  // that cannot be read costs the names, never the connect.
  private async directoryNames(grant: GrantDoc): Promise<Map<string, string>> {
    try {
      const users = await this.directory(grant);
      return new Map(users.filter((user) => user.name).map((user) => [user.address, user.name]));
    } catch (error) {
      this.logger.warn({ err: error, grantId: grant.id }, 'Could not read the directory for names');
      return new Map();
    }
  }

  private async directory(grant: GrantDoc) {
    if (grant.provider === 'google') {
      return listWorkspaceUsers(this.requireGoogle().keyFile, grant.adminEmail ?? '', grant.domain);
    }
    const token = await orgAccessToken(this.requireMicrosoft(), grant.tenantId ?? '');
    return listOrgUsers(token, grant.domain);
  }

  private async markFailed(grant: GrantDoc, error: unknown, status?: 'invalid') {
    await this.db.mailboxGrant.updateMany({
      where: { id: grant.id, workspaceId: grant.workspaceId },
      data: { lastError: reasonOf(error), lastCheckedAt: new Date(), ...(status ? { status } : {}) },
    });
  }

  private async findOwned(workspace: ActiveWorkspace, grantId: string): Promise<GrantDoc> {
    const grant = await this.db.mailboxGrant.findFirst({ where: { id: grantId, workspaceId: workspace.id } });
    if (!grant) throw new AppError('NOT_FOUND');
    return grant;
  }

  private async findActive(workspace: ActiveWorkspace, grantId: string): Promise<GrantDoc> {
    const grant = await this.findOwned(workspace, grantId);
    if (grant.status !== 'active')
      throw new AppError('GRANT_NOT_APPROVED', 'Check the connection first: it is not active yet.');
    return grant;
  }

  private requireEnabled(provider: GrantProvider) {
    if (provider === 'google') this.requireGoogle();
    else this.requireMicrosoft();
  }

  private requireGoogle() {
    const google = googleDelegation(this.config);
    if (!google) throw new AppError('CONNECT_METHOD_OFF');
    return google;
  }

  private requireMicrosoft() {
    const app = microsoftApp(this.config);
    if (!app) throw new AppError('CONNECT_METHOD_OFF');
    return app;
  }

  private toSummary(grant: GrantDoc): GrantSummary {
    return {
      id: grant.id,
      provider: grant.provider as GrantProvider,
      domain: grant.domain,
      adminEmail: grant.adminEmail ?? undefined,
      status: grant.status,
      lastError: grant.lastError ?? undefined,
      lastCheckedAt: grant.lastCheckedAt ?? undefined,
      adminSignedIn: Boolean(grant.adminSignedInAt),
      dnsRecord: {
        type: 'TXT',
        name: proofRecordName(grant.domain),
        value: proofRecordValue(this.config.BETTER_AUTH_SECRET, grant.workspaceId, grant.provider, grant.domain),
      },
    };
  }
}

/** People paste an address or a website as often as a domain: "Sam@Acme.com" and "www.acme.com" both mean acme.com. */
export function companyDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^.*@/, '')
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '');
}

/** A Microsoft connection only works for a domain whose email Microsoft receives; say so before anything else. */
async function requireMicrosoftMail(domain: string): Promise<void> {
  const host = await receivingHost(`postmaster@${domain}`);
  if (host === 'google') {
    throw new AppError('MAILBOX_HOSTED_BY_GOOGLE', `Email for ${domain} is handled by Google. Choose Google instead.`);
  }
  if (host === 'other') {
    throw new AppError('MAILBOX_HOSTED_ELSEWHERE', `Email for ${domain} is not handled by Microsoft 365.`);
  }
}

function reasonOf(error: unknown): string {
  return error instanceof AppError ? error.message : 'Something went wrong on our side.';
}
