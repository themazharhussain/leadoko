import { randomUUID } from 'node:crypto';
import { DB, type Db, type Template } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { type VersionStats, VersionStatsService, versionKey } from '../campaigns/version-stats.service.js';
import { AppError } from '../errors/error-codes.js';
import { containsText, type Page, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import { cleanDisplayName } from '../text/display-name.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import {
  TEMPLATE_EMAILS_MAX,
  type TemplateCreate,
  type TemplateEmailInput,
  type TemplateView,
} from './template-dto.js';

// Saved emails (docs/contacts.md, Saved emails). Every read and write is pinned to the caller's workspace; a
// campaign says which saved email it came from, which is how "used by" is answered.

type TemplateEmail = PrismaJson.TemplateEmail;
type StoredTemplate = Template;
type UsedBy = Map<string, { id: string; name: string }[]>;

@Injectable()
export class TemplatesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly versionStats: VersionStatsService
  ) {}

  async list(workspace: ActiveWorkspace, search: string | undefined, page: PageQuery): Promise<Page<TemplateView>> {
    const query = pageQuery(page);
    const docs = await this.db.template.findMany({
      where: { workspaceId: workspace.id, ...(search ? { name: containsText(search) } : {}), ...query.where },
      orderBy: query.orderBy,
      take: query.take,
    });
    const usedBy = await this.usedBy(workspace, docs);
    return toPage(docs, page, (doc) => toView(doc, usedBy));
  }

  /** One saved email, with how each version of each email has done across the campaigns built from it. */
  async get(workspace: ActiveWorkspace, templateId: string): Promise<TemplateView> {
    const template = await this.owned(workspace, templateId);
    const usedBy = await this.usedBy(workspace, [template]);
    const campaignIds = (usedBy.get(template.id) ?? []).map((campaign) => campaign.id);
    return toView(template, usedBy, await this.versionStats.statsFor(workspace.id, campaignIds));
  }

  /** A new saved email; without emails it starts with one blank first email. */
  async create(workspace: ActiveWorkspace, userId: string, input: TemplateCreate, requestId?: string) {
    const created = await this.db.template.create({
      data: {
        workspaceId: workspace.id,
        name: cleanDisplayName(input.name, 'workspace'),
        emails: input.emails ?? [blankEmail()],
        createdBy: userId,
      },
    });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'template.created',
      targetId: created.id,
      requestId,
    });
    return this.get(workspace, created.id);
  }

  async rename(workspace: ActiveWorkspace, templateId: string, name: string): Promise<void> {
    await this.owned(workspace, templateId);
    await this.db.template.updateMany({
      where: { id: templateId, workspaceId: workspace.id },
      data: { name: cleanDisplayName(name, 'workspace') },
    });
  }

  /** Replaces one email with all its versions; an id not seen before adds a reminder at the end. */
  async saveEmail(workspace: ActiveWorkspace, templateId: string, emailId: string, input: TemplateEmailInput) {
    const template = await this.owned(workspace, templateId);
    const email: TemplateEmail = { id: emailId, ...input };
    const index = template.emails.findIndex((entry) => entry.id === emailId);
    const emails = index === -1 ? [...template.emails, email] : template.emails.with(index, email);
    if (emails.length > TEMPLATE_EMAILS_MAX) {
      throw new AppError('VALIDATION_FAILED', `A saved email holds at most ${TEMPLATE_EMAILS_MAX} emails.`);
    }
    await this.db.template.updateMany({ where: { id: templateId, workspaceId: workspace.id }, data: { emails } });
  }

  /** Removes a reminder. The first email stays: a saved email with nothing in it is no use to a campaign. */
  async removeEmail(workspace: ActiveWorkspace, templateId: string, emailId: string): Promise<void> {
    const template = await this.owned(workspace, templateId);
    const emails = template.emails.filter((entry) => entry.id !== emailId);
    if (emails.length === template.emails.length) throw new AppError('NOT_FOUND');
    if (emails.length === 0) throw new AppError('VALIDATION_FAILED', 'A saved email keeps its first email.');
    await this.db.template.updateMany({ where: { id: templateId, workspaceId: workspace.id }, data: { emails } });
  }

  private async owned(workspace: ActiveWorkspace, templateId: string): Promise<StoredTemplate> {
    const template = await this.db.template.findFirst({ where: { id: templateId, workspaceId: workspace.id } });
    if (!template) throw new AppError('NOT_FOUND');
    return template;
  }

  // The live campaigns built from each of these saved emails, in one query.
  private async usedBy(workspace: ActiveWorkspace, templates: StoredTemplate[]): Promise<UsedBy> {
    const usedBy: UsedBy = new Map();
    if (templates.length === 0) return usedBy;
    const campaigns = await this.db.campaign.findMany({
      where: { workspaceId: workspace.id, templateId: { in: templates.map((t) => t.id) }, deletedAt: null },
      select: { id: true, name: true, templateId: true },
      orderBy: { id: 'desc' },
    });
    for (const campaign of campaigns) {
      if (!campaign.templateId) continue;
      const key = campaign.templateId;
      usedBy.set(key, [...(usedBy.get(key) ?? []), { id: campaign.id, name: campaign.name }]);
    }
    return usedBy;
  }
}

function blankEmail(): TemplateEmail {
  return { id: randomUUID(), waitDays: 0, versions: [{ subject: '', body: '' }] };
}

// The list leaves version numbers out (each would cost a count per saved email); the saved email's own page has them.
function toView(template: StoredTemplate, usedBy: UsedBy, stats: VersionStats = new Map()): TemplateView {
  return {
    id: template.id,
    name: template.name,
    emails: template.emails.map((email, emailIndex) => ({
      id: email.id,
      waitDays: email.waitDays,
      versions: email.versions.map((version, index) => ({
        ...version,
        ...(stats.get(versionKey(emailIndex, index)) ?? { sent: 0, opened: 0, replied: 0 }),
      })),
    })),
    usedBy: usedBy.get(template.id) ?? [],
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  };
}
