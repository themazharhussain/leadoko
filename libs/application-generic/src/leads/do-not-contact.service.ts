import { DB, type Db, isUniqueViolation, type Suppression, type SuppressionList } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../errors/error-codes.js';
import { containsText, type Page, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import { cleanDisplayName } from '../text/display-name.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import type { DoNotContactCheckView, DoNotContactEntryView, DoNotContactListView } from './do-not-contact-dto.js';
import {
  businessOf,
  type DoNotContactValue,
  domainOf,
  parseDoNotContactValue,
  stemOf,
} from './do-not-contact-value.js';
import { DO_NOT_CONTACT_HAND_LIST_NAME, DO_NOT_CONTACT_SIMILAR_MAX, DO_NOT_CONTACT_STEM_MIN_CHARS } from './limits.js';
import type { SuppressionReason } from './suppression.schema.js';
import type { SuppressionListSource } from './suppression-list.schema.js';

// Do not contact, the customer's view of the suppressions collection (docs/contacts.md). A list only groups
// entries; the planner and the sender read suppressions directly, so an entry blocks the moment it is written.
// Opt-outs and bounces are suppressions with no list: shown by a check, never removable from here.

const HOW: Record<SuppressionListSource, string> = { upload: 'Uploaded', hand: 'Typed in one at a time' };

export type ListImport = { added: number; alreadyThere: number; invalid: number; listId: string };

@Injectable()
export class DoNotContactService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async listLists(
    workspace: ActiveWorkspace,
    search: string | undefined,
    page: PageQuery
  ): Promise<Page<DoNotContactListView>> {
    const { where, orderBy, take } = pageQuery(page);
    const rows = await this.db.suppressionList.findMany({
      where: { workspaceId: workspace.id, ...(search ? { name: containsText(search) } : {}), ...where },
      orderBy,
      take,
    });
    const counts = await Promise.all(rows.map((list) => this.entryCount(workspace, list.id)));
    return toPage(rows, page, (list) => toListView(list, counts[rows.indexOf(list)] ?? 0));
  }

  async getList(workspace: ActiveWorkspace, listId: string): Promise<DoNotContactListView> {
    const list = await this.ownedList(workspace, listId);
    return toListView(list, await this.entryCount(workspace, list.id));
  }

  async listEntries(
    workspace: ActiveWorkspace,
    listId: string,
    search: string | undefined,
    page: PageQuery
  ): Promise<Page<DoNotContactEntryView>> {
    await this.ownedList(workspace, listId);
    const { where, orderBy, take } = pageQuery(page);
    const rows = await this.db.suppression.findMany({
      where: { workspaceId: workspace.id, listId, ...(search ? { value: containsText(search) } : {}), ...where },
      orderBy,
      take,
    });
    return toPage(rows, page, toEntryView);
  }

  /** Is this website or address blocked, by itself or by its whole business, and what is close to it. */
  async check(workspace: ActiveWorkspace, raw: string): Promise<DoNotContactCheckView> {
    const parsed = parseDoNotContactValue(raw);
    if (!parsed) return { value: raw.trim().toLowerCase(), valid: false, similar: [] };
    const blockedBy = parsed.kind === 'email' ? [parsed.value, domainOf(parsed.value)] : [parsed.value];
    const match = await this.db.suppression.findFirst({
      where: { workspaceId: workspace.id, value: { in: blockedBy } },
      orderBy: { kind: 'asc' },
    });
    const similar = await this.similarTo(workspace, parsed, match?.id);
    const lists = await this.listNames(workspace, [match, ...similar]);
    return {
      value: parsed.value,
      valid: true,
      match: match
        ? {
            ...toEntryView(match),
            list: lists.get(match.listId ?? '') ?? null,
            reason: match.reason as SuppressionReason,
          }
        : undefined,
      similar: similar.flatMap((entry) => {
        const list = lists.get(entry.listId ?? '');
        return list ? [{ ...toEntryView(entry), list }] : [];
      }),
    };
  }

  /** Adds websites and addresses to a list, or to "Added by hand". Anything already blocked is left as it is. */
  async add(workspace: ActiveWorkspace, userId: string, values: string[], listId?: string) {
    const list = listId ? await this.ownedList(workspace, listId) : await this.handList(workspace, userId);
    let added = 0;
    for (const parsed of uniqueValues(values.map(parseDoNotContactValue))) {
      if (await this.insert(workspace, list.id, parsed)) added += 1;
    }
    return { added };
  }

  /** An uploaded list of the businesses the customer already works with: every line becomes a blocked website. */
  async importList(workspace: ActiveWorkspace, userId: string, name: string, lines: string[]): Promise<ListImport> {
    const list = await this.listNamed(workspace, userId, name);
    const businesses = lines.map(businessOf);
    const counts = { added: 0, alreadyThere: 0, invalid: businesses.filter((value) => value === null).length };
    for (const value of new Set(businesses.filter((value): value is string => value !== null))) {
      if (await this.insert(workspace, list.id, { value, kind: 'domain' })) counts.added += 1;
      else counts.alreadyThere += 1;
    }
    return { ...counts, listId: list.id };
  }

  /** Only an entry on a list can go; an opt-out or a bounce answers 404 like an entry that does not exist. */
  async removeEntry(workspace: ActiveWorkspace, entryId: string): Promise<void> {
    const removed = await this.db.suppression.deleteMany({
      where: { id: entryId, workspaceId: workspace.id, NOT: { listId: null } },
    });
    if (removed.count === 0) throw new AppError('NOT_FOUND');
  }

  async renameList(workspace: ActiveWorkspace, listId: string, name: string): Promise<void> {
    await this.ownedList(workspace, listId);
    await this.db.suppressionList.updateMany({
      where: { id: listId, workspaceId: workspace.id },
      data: { name: cleanDisplayName(name, 'workspace') },
    });
  }

  /** Deletes the list and every entry on it, so the people on it may be emailed again. */
  async deleteList(workspace: ActiveWorkspace, listId: string): Promise<void> {
    await this.ownedList(workspace, listId);
    await this.db.suppression.deleteMany({ where: { workspaceId: workspace.id, listId } });
    await this.db.suppressionList.deleteMany({ where: { id: listId, workspaceId: workspace.id } });
  }

  private async insert(workspace: ActiveWorkspace, listId: string, entry: DoNotContactValue): Promise<boolean> {
    try {
      await this.db.suppression.create({ data: { workspaceId: workspace.id, ...entry, reason: 'manual', listId } });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  private async similarTo(workspace: ActiveWorkspace, parsed: DoNotContactValue, except?: string) {
    const stem = stemOf(parsed);
    if (stem.length < DO_NOT_CONTACT_STEM_MIN_CHARS) return [];
    return this.db.suppression.findMany({
      where: {
        workspaceId: workspace.id,
        NOT: { listId: null },
        value: containsText(stem),
        ...(except ? { id: { not: except } } : {}),
      },
      orderBy: { id: 'desc' },
      take: DO_NOT_CONTACT_SIMILAR_MAX,
    });
  }

  private async listNames(workspace: ActiveWorkspace, entries: (Suppression | null | undefined)[]) {
    const ids = [...new Set(entries.flatMap((entry) => (entry?.listId ? [entry.listId] : [])))];
    const names = new Map<string, { id: string; name: string }>();
    if (ids.length === 0) return names;
    const lists = await this.db.suppressionList.findMany({
      where: { workspaceId: workspace.id, id: { in: ids } },
      select: { id: true, name: true },
    });
    for (const list of lists) names.set(list.id, { id: list.id, name: list.name });
    return names;
  }

  private async entryCount(workspace: ActiveWorkspace, listId: string): Promise<number> {
    return this.db.suppression.count({ where: { workspaceId: workspace.id, listId } });
  }

  private async ownedList(workspace: ActiveWorkspace, listId: string): Promise<SuppressionList> {
    const list = await this.db.suppressionList.findFirst({ where: { id: listId, workspaceId: workspace.id } });
    if (!list) throw new AppError('NOT_FOUND');
    return list;
  }

  // The one list for entries typed in; made the first time one is.
  private async handList(workspace: ActiveWorkspace, userId: string): Promise<SuppressionList> {
    const existing = await this.db.suppressionList.findFirst({ where: { workspaceId: workspace.id, source: 'hand' } });
    return existing ?? this.createList(workspace, userId, DO_NOT_CONTACT_HAND_LIST_NAME, 'hand');
  }

  // A second upload under the same name adds to the first list instead of making a twin.
  private async listNamed(workspace: ActiveWorkspace, userId: string, raw: string): Promise<SuppressionList> {
    const name = cleanDisplayName(raw, 'workspace');
    const existing = await this.db.suppressionList.findFirst({
      where: { workspaceId: workspace.id, name: { equals: name, mode: 'insensitive' } },
    });
    return existing ?? this.createList(workspace, userId, name, 'upload');
  }

  private async createList(workspace: ActiveWorkspace, userId: string, name: string, source: SuppressionListSource) {
    return this.db.suppressionList.create({ data: { workspaceId: workspace.id, name, source, createdBy: userId } });
  }
}

function uniqueValues(parsed: (DoNotContactValue | null)[]): DoNotContactValue[] {
  const seen = new Map<string, DoNotContactValue>();
  for (const value of parsed) if (value && !seen.has(value.value)) seen.set(value.value, value);
  return [...seen.values()];
}

function toListView(list: SuppressionList, entries: number): DoNotContactListView {
  return {
    id: list.id,
    name: list.name,
    how: HOW[list.source as SuppressionListSource],
    addedAt: list.createdAt.toISOString(),
    entries,
  };
}

export function toEntryView(entry: Suppression): DoNotContactEntryView {
  return { id: entry.id, value: entry.value, kind: entry.kind === 'domain' ? 'site' : 'email' };
}
