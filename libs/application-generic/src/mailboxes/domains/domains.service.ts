import { DB, type Db, type Domain, isUniqueViolation, mergeJson, Prisma } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { AppError } from '../../errors/error-codes.js';
import { containsText, type PageQuery, pageQuery, toPage } from '../../http/paging.js';
import { QUEUES } from '../../queues/queue-names.js';
import { BRAKE_BOUNCE_WINDOW_DAYS } from '../../warmup/shared/pattern-limits.js';
import type { ActiveWorkspace } from '../../workspaces/workspaces.service.js';
import type { MAILBOX_PROVIDERS } from '../mailbox.schema.js';
import { domainOf, isSharedMailDomain } from '../provider-detect.js';
import { checkDomainAuth } from './dns-auth.js';
import type { DNS_STATES, DomainProvider } from './domain.schema.js';
import { type DomainHealth, domainHealth } from './domain-health.js';

export type DomainCheckJob = { domainId: string; workspaceId: string };

// "Check now" reuses a result this fresh, so the button cannot be used to hammer DNS.
const RECHECK_AFTER_MS = 60_000;
const DAY_MS = 86_400_000;

type DomainDoc = Domain;
export type DomainSummary = ReturnType<typeof toDomainSummary> & { health: DomainHealth };

export type DomainListQuery = PageQuery & { search?: string; status?: (typeof DNS_STATES)[number] };

/** Sending domains and their SPF, DKIM and DMARC records (docs/connect.md, Domain records). */
@Injectable()
export class DomainsService {
  private readonly logger = new Logger(DomainsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @InjectQueue(QUEUES.DOMAIN_CHECK) private readonly queue: Queue<DomainCheckJob>
  ) {}

  /**
   * The domain record for a mailbox's address, created on first use with its first check queued. Shared mail
   * services (gmail.com...) get none. Nor does a domain another workspace already holds: one owner per domain.
   */
  async attachMailbox(
    workspaceId: string,
    address: string,
    mailboxProvider: (typeof MAILBOX_PROVIDERS)[number]
  ): Promise<string | undefined> {
    const name = domainOf(address);
    if (!name || isSharedMailDomain(name)) return undefined;
    const provider: DomainProvider = mailboxProvider === 'imap' ? 'other' : mailboxProvider;
    try {
      // A domain another workspace holds does not match this where, so the create runs into the unique name.
      const domain = await this.db.domain.upsert({
        where: { name, workspaceId },
        create: { workspaceId, name, provider },
        update: {},
      });
      if (!domain.dns.checkedAt) await this.queueCheck(workspaceId, domain.id);
      return domain.id;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      this.logger.warn({ domain: name }, 'Domain belongs to another workspace; mailbox connected without it');
      return undefined;
    }
  }

  async list(workspace: ActiveWorkspace, query: DomainListQuery) {
    const { where, orderBy, take } = pageQuery(query);
    const domains = await this.db.domain.findMany({
      where: { ...domainFilter(query), ...where, workspaceId: workspace.id },
      orderBy,
      take,
    });
    const blocks = await this.reputationBlocksByDomain(workspace.id, domains.slice(0, query.limit));
    return toPage(domains, query, (domain) => this.summaryWithHealth(domain, blocks));
  }

  /** Every domain of the workspace with its traffic light, for the alerts list. A workspace has few domains. */
  async allWithHealth(workspaceId: string): Promise<DomainSummary[]> {
    const domains = await this.db.domain.findMany({ where: { workspaceId }, orderBy: { id: 'asc' } });
    const blocks = await this.reputationBlocksByDomain(workspaceId, domains);
    return domains.map((domain) => this.summaryWithHealth(domain, blocks));
  }

  /** "Check now": runs the check straight away and returns the result. */
  async checkNow(workspace: ActiveWorkspace, domainId: string): Promise<DomainSummary> {
    const domain = await this.db.domain.findFirst({ where: { id: domainId, workspaceId: workspace.id } });
    if (!domain) throw new AppError('NOT_FOUND');
    const fresh = domain.dns.checkedAt && Date.now() - domain.dns.checkedAt.getTime() < RECHECK_AFTER_MS;
    const checked = fresh ? domain : await this.check(domain);
    return this.summaryWithHealth(checked, await this.reputationBlocksByDomain(workspace.id, [checked]));
  }

  private summaryWithHealth(domain: DomainDoc, blocks: Map<string, number>): DomainSummary {
    const summary = toDomainSummary(domain);
    const reputationBlocks = blocks.get(domain.id) ?? 0;
    return { ...summary, health: domainHealth({ ...summary.dns, reputationBlocks }) };
  }

  // Bounces over 30 days that named a blocklist or the sender's reputation, per domain, through the workspace's own
  // client inboxes on it (docs/portal.md, Domain health).
  private async reputationBlocksByDomain(workspaceId: string, domains: DomainDoc[]) {
    const blocks = new Map<string, number>();
    if (domains.length === 0) return blocks;
    const inboxes = await this.db.mailbox.findMany({
      where: { workspaceId, kind: 'client', domainId: { in: domains.map((domain) => domain.id) } },
      select: { id: true, domainId: true },
    });
    if (inboxes.length === 0) return blocks;
    const rows = await this.db.inboundMessage.groupBy({
      by: ['mailboxId'],
      where: {
        workspaceId,
        mailboxId: { in: inboxes.map((inbox) => inbox.id) },
        kind: 'bounce',
        bounceCause: 'reputation_block',
        receivedAt: { gte: new Date(Date.now() - BRAKE_BOUNCE_WINDOW_DAYS * DAY_MS) },
      },
      _count: { _all: true },
    });
    const domainOfInbox = new Map(inboxes.map((inbox) => [inbox.id, inbox.domainId]));
    for (const row of rows) {
      const domainId = domainOfInbox.get(row.mailboxId);
      if (domainId) blocks.set(domainId, (blocks.get(domainId) ?? 0) + row._count._all);
    }
    return blocks;
  }

  /** The queued check for one domain (engine). */
  async checkOne(job: DomainCheckJob): Promise<void> {
    const domain = await this.db.domain.findFirst({ where: { id: job.domainId, workspaceId: job.workspaceId } });
    if (domain) await this.check(domain);
  }

  /** The daily check of every domain (engine). One domain failing to check never stops the rest. */
  async checkAll(): Promise<void> {
    const domains = await acrossWorkspaces('daily record check of every sending domain', () =>
      this.db.domain.findMany({ orderBy: { id: 'asc' } })
    );
    for (const domain of domains) {
      try {
        await this.check(domain);
      } catch (error) {
        this.logger.error({ err: error, domain: domain.name }, 'Domain record check failed');
      }
    }
  }

  private async check(domain: DomainDoc): Promise<DomainDoc> {
    const result = await checkDomainAuth(domain.name);
    const failingSince =
      result.state === 'failing'
        ? (domain.dns.failingSince ?? new Date())
        : result.state === 'passing'
          ? null
          : undefined;
    // The records are merged key by key, so a concurrent writer of another dns key is never undone.
    const optional: [string, unknown][] = [
      ['dmarcPolicy', result.dmarc.policy],
      // "Unknown" (DNS did not answer) leaves the failing clock as it was: a hiccup neither starts nor stops it.
      ['failingSince', failingSince],
    ];
    const set: Record<string, unknown> = {
      state: result.state,
      spf: result.spf.found && !result.spf.duplicate,
      dkim: result.dkim.status === 'found',
      dkimSelectors: result.dkim.selectors,
      dmarc: result.dmarc.found,
      mx: result.mx,
      problems: result.problems,
      checkedAt: new Date(),
    };
    const unset: string[] = [];
    for (const [key, value] of optional) {
      if (value) set[key] = value;
      else if (key === 'dmarcPolicy' || value === null) unset.push(key);
    }
    await mergeJson(this.db, {
      table: 'domains',
      column: 'dns',
      set,
      unset,
      where: Prisma.sql`"id" = ${domain.id}::uuid AND "workspaceId" = ${domain.workspaceId}::uuid`,
    });
    const updated = await this.db.domain.findFirst({ where: { id: domain.id, workspaceId: domain.workspaceId } });
    if (result.state !== domain.dns.state) {
      this.logger.log({ domain: domain.name, from: domain.dns.state, to: result.state }, 'Domain records changed');
    }
    return updated ?? domain;
  }

  private async queueCheck(workspaceId: string, domainId: string): Promise<void> {
    // The id makes a second connect on the same new domain reuse the queued check instead of adding another.
    await this.queue.add('check', { domainId, workspaceId }, { jobId: `domain-${domainId}` });
  }
}

/** The filters a domain list shares with the admin list. `status` is the state of the domain's DNS records. */
export function domainFilter(query: {
  search?: string;
  status?: (typeof DNS_STATES)[number];
}): Prisma.DomainWhereInput {
  return {
    ...(query.search ? { name: containsText(query.search) } : {}),
    ...(query.status ? { dns: { path: ['state'], equals: query.status } } : {}),
  };
}

export function toDomainSummary(domain: DomainDoc) {
  return {
    id: domain.id,
    name: domain.name,
    provider: domain.provider,
    dns: {
      state: domain.dns.state ?? 'unknown',
      spf: domain.dns.spf ?? false,
      dkim: domain.dns.dkim ?? false,
      dmarc: domain.dns.dmarc ?? false,
      dmarcPolicy: domain.dns.dmarcPolicy ?? undefined,
      problems: domain.dns.problems ?? [],
      checkedAt: domain.dns.checkedAt,
      failingSince: domain.dns.failingSince,
    },
  };
}
