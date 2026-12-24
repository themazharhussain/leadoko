import { DB, type Db, type Mailbox, type Prisma } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { AuditService } from '../../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../../workspaces/workspaces.service.js';
import { readGmailSignature } from '../google/gmail-signature.js';
import { delegatedAccessToken } from '../google/google-workspace.js';
import type { MailboxStatus } from '../mailbox.schema.js';
import { mailboxFilter } from '../mailbox-summary.js';
import { fillSignature, type SignatureSender, unknownPlaceholders } from './placeholders.js';
import {
  cleanSignatureHtml,
  defaultSignature,
  SIGNATURE_HTML_MAX,
  SIGNATURE_TEXT_MAX,
  signatureText,
} from './signature-html.js';

// Reading, writing and importing a mailbox's signature (docs/signature.md).

/** Reads the person's Gmail signature through the whole-company connection. Swapped for a fake in tests. */
export const GMAIL_SIGNATURE_READER = Symbol('GMAIL_SIGNATURE_READER');
export type GmailSignatureReader = (keyFile: string, address: string) => Promise<string>;
export const readThroughDelegation: GmailSignatureReader = async (keyFile, address) =>
  readGmailSignature(await delegatedAccessToken(keyFile, address), address);

export type SignatureView = {
  html: string;
  text: string;
  append: boolean;
  // default: nobody has written or imported one yet, so emails sign with "Best regards," and the name.
  source: 'default' | 'manual' | 'provider';
  importedAt?: string;
  // Only a Google whole-company mailbox can bring in its Gmail signature.
  canImport: boolean;
};

export type SignatureTarget = { ids: string[] } | { filter: { status?: MailboxStatus; search?: string } };

type OwnedMailbox = Pick<Mailbox, 'id' | 'address' | 'displayName' | 'provider' | 'auth' | 'signature'>;

const VIEW_FIELDS = {
  id: true,
  address: true,
  displayName: true,
  provider: true,
  auth: true,
  signature: true,
} as const;
// One bulk save touches at most this many mailboxes, so a single request stays quick.
const BULK_MAX = 1000;
// Row updates run this many at a time.
const WRITE_BATCH = 50;

@Injectable()
export class SignaturesService {
  private readonly logger = new Logger(SignaturesService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    @Inject(GMAIL_SIGNATURE_READER) private readonly readGmail: GmailSignatureReader,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async get(workspace: ActiveWorkspace, mailboxId: string): Promise<SignatureView> {
    return toView(await this.findOwned(workspace, mailboxId));
  }

  /** Saves what the customer wrote: placeholders filled for this mailbox, then cleaned. */
  async save(
    workspace: ActiveWorkspace,
    userId: string,
    mailboxId: string,
    input: { html: string; append: boolean },
    requestId?: string
  ): Promise<SignatureView> {
    const mailbox = await this.findOwned(workspace, mailboxId);
    const signature = { ...prepare(input.html, senderOf(mailbox)), append: input.append, source: 'manual' as const };
    const [saved] = await this.db.mailbox.updateManyAndReturn({
      where: { id: mailboxId, workspaceId: workspace.id },
      data: { signature },
      select: VIEW_FIELDS,
    });
    if (!saved) throw new AppError('NOT_FOUND');
    await this.record(workspace, userId, 'mailbox.signature_saved', mailboxId, requestId);
    return toView(saved);
  }

  /** One signature for many mailboxes; each gets its own name and address in the placeholders. */
  async saveMany(
    workspace: ActiveWorkspace,
    userId: string,
    target: SignatureTarget,
    html: string,
    requestId?: string
  ): Promise<{ count: number }> {
    // Checked once up front, so a bad signature fails the whole request rather than half of it.
    prepare(html, { address: 'check@example.com' });
    const selector: Prisma.MailboxWhereInput =
      'ids' in target ? { id: { in: target.ids } } : mailboxFilter(target.filter);
    const found = await this.db.mailbox.findMany({
      where: { ...selector, kind: 'client', workspaceId: workspace.id },
      select: VIEW_FIELDS,
      take: BULK_MAX,
    });
    // The whole signature is rewritten (the text, the source, and no import date), keeping each one's own append choice.
    for (let start = 0; start < found.length; start += WRITE_BATCH) {
      await Promise.all(
        found.slice(start, start + WRITE_BATCH).map((mailbox) =>
          this.db.mailbox.updateMany({
            where: { id: mailbox.id, workspaceId: workspace.id },
            data: {
              signature: {
                ...prepare(html, senderOf(mailbox)),
                append: mailbox.signature?.append ?? true,
                source: 'manual',
              },
            },
          })
        )
      );
    }
    await this.record(workspace, userId, 'mailbox.signature_saved', `${found.length} mailboxes`, requestId);
    return { count: found.length };
  }

  /** The import button: replaces the stored signature with Gmail's, unless Gmail has none. */
  async importFromGmail(
    workspace: ActiveWorkspace,
    userId: string,
    mailboxId: string,
    requestId?: string
  ): Promise<{ result: 'imported' | 'empty'; signature: SignatureView }> {
    const mailbox = await this.findOwned(workspace, mailboxId);
    const keyFile = this.config.GOOGLE_DELEGATION_KEY_FILE;
    if (!canImport(mailbox) || !keyFile) throw new AppError('SIGNATURE_IMPORT_UNSUPPORTED');
    const imported = await this.store(workspace.id, mailbox, await this.readGmail(keyFile, mailbox.address));
    if (!imported) return { result: 'empty', signature: toView(mailbox) };
    await this.record(workspace, userId, 'mailbox.signature_imported', mailboxId, requestId);
    return { result: 'imported', signature: toView(imported) };
  }

  /** On a whole-company connect: brings in the Gmail signature, and never fails the connect over it. */
  async importOnConnect(workspaceId: string, mailboxId: string): Promise<void> {
    const keyFile = this.config.GOOGLE_DELEGATION_KEY_FILE;
    try {
      const mailbox = await this.db.mailbox.findFirst({ where: { id: mailboxId, workspaceId }, select: VIEW_FIELDS });
      // A signature someone already wrote here is theirs; only a fresh mailbox takes Gmail's on connect.
      if (!mailbox || !keyFile || !canImport(mailbox) || mailbox.signature) return;
      await this.store(workspaceId, mailbox, await this.readGmail(keyFile, mailbox.address));
    } catch (error) {
      this.logger.warn({ err: error, mailboxId: mailboxId }, 'Could not bring in the Gmail signature');
    }
  }

  // An empty or unusable Gmail signature is not a signature to keep: it never replaces one written here.
  private async store(workspaceId: string, mailbox: OwnedMailbox, gmailHtml: string) {
    const html = cleanSignatureHtml(gmailHtml);
    if (!html || html.length > SIGNATURE_HTML_MAX) return null;
    const signature: PrismaJson.MailboxSignature = {
      html,
      text: signatureText(html).slice(0, SIGNATURE_TEXT_MAX),
      append: mailbox.signature?.append ?? true,
      source: 'provider',
      importedAt: new Date(),
    };
    const [stored] = await this.db.mailbox.updateManyAndReturn({
      where: { id: mailbox.id, workspaceId },
      data: { signature },
      select: VIEW_FIELDS,
    });
    return stored ?? null;
  }

  private async findOwned(workspace: ActiveWorkspace, mailboxId: string): Promise<OwnedMailbox> {
    const mailbox = await this.db.mailbox.findFirst({
      where: { id: mailboxId, workspaceId: workspace.id, kind: 'client' },
      select: VIEW_FIELDS,
    });
    if (!mailbox) throw new AppError('NOT_FOUND');
    return mailbox;
  }

  private async record(
    workspace: ActiveWorkspace,
    userId: string,
    action: string,
    targetId: string,
    requestId?: string
  ) {
    await this.audit.record({ workspaceId: workspace.id, userId, action, targetId, requestId });
  }
}

/** Placeholders filled, cleaned, measured. Throws the customer-facing reason when it cannot be saved. */
export function prepare(html: string, sender: SignatureSender): { html: string; text: string } {
  const unknown = unknownPlaceholders(html);
  if (unknown.length) {
    throw new AppError('SIGNATURE_PLACEHOLDER_UNKNOWN', `We cannot fill ${unknown.slice(0, 3).join(', ')}. ${hint}`);
  }
  const cleaned = cleanSignatureHtml(fillSignature(html, sender, { html: true }));
  const text = signatureText(cleaned);
  if (cleaned.length > SIGNATURE_HTML_MAX || text.length > SIGNATURE_TEXT_MAX)
    throw new AppError('SIGNATURE_TOO_LARGE');
  return { html: cleaned, text };
}

const hint = 'Use {{sender.firstName}}, {{sender.lastName}}, {{sender.fullName}} or {{sender.email}}.';

function senderOf(mailbox: Pick<Mailbox, 'address' | 'displayName'>): SignatureSender {
  return { name: mailbox.displayName ?? undefined, address: mailbox.address };
}

function canImport(mailbox: Pick<Mailbox, 'provider' | 'auth'>): boolean {
  return mailbox.provider === 'google' && mailbox.auth === 'delegation';
}

export function toView(mailbox: OwnedMailbox): SignatureView {
  const stored = mailbox.signature;
  const base = { canImport: canImport(mailbox) };
  if (!stored)
    return { ...defaultSignature(mailbox.displayName ?? undefined), append: true, source: 'default', ...base };
  return {
    html: stored.html,
    text: stored.text,
    append: stored.append,
    source: stored.source,
    ...(stored.importedAt ? { importedAt: stored.importedAt.toISOString() } : {}),
    ...base,
  };
}
