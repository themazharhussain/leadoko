import { DB, type Db } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { openSecret, type SecretKey, sealSecret, secretKeyFromBase64 } from '../../crypto/secrets.js';
import { AppError } from '../../errors/error-codes.js';
import { QUEUES } from '../../queues/queue-names.js';
import { AuditService } from '../../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../../workspaces/workspaces.service.js';
import { GrantsService } from '../grants/grants.service.js';
import { MailboxesService } from '../mailboxes.service.js';
import { detectProvider } from '../provider-detect.js';
import { textToSignatureHtml } from '../signatures/signature-html.js';
import { SignaturesService } from '../signatures/signatures.service.js';
import { type ImportProblem, parseImportCsv } from './import-parse.js';
import type { ImportRowResult } from './mailbox-import.schema.js';

export type ImportJob = { importId: string; workspaceId: string; userId: string };

// Rows are tested a few at a time: fast enough for 50, gentle enough that no provider sees a login burst.
const CONCURRENCY = 8;

type ImportRow = PrismaJson.ImportRow;
type RowOutcome = { result: ImportRowResult; reason?: string; mailboxId?: string };

@Injectable()
export class ImportsService {
  private readonly secretKey: SecretKey;

  constructor(
    @Inject(DB) private readonly db: Db,
    @InjectQueue(QUEUES.MAILBOX_IMPORT) private readonly queue: Queue<ImportJob>,
    private readonly mailboxes: MailboxesService,
    private readonly grants: GrantsService,
    private readonly signatures: SignaturesService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) config: AppConfig
  ) {
    this.secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
  }

  /** Saves the import and hands it to the engine; the reply comes back at once with every row queued. */
  /** What an import of this file would do, without creating anything: the rows ready, and each problem with why. */
  check(csv: string): { ready: number; problems: ImportProblem[]; total: number } {
    const { rows, problems } = parseImportCsv(csv);
    return { ready: rows.length, problems, total: rows.length + problems.length };
  }

  /** Imports the file's ready rows in the background; rows with a problem are left out (check shows them first). */
  async start(workspace: ActiveWorkspace, userId: string, csv: string, requestId?: string) {
    const { rows: ready } = parseImportCsv(csv);
    if (ready.length === 0) {
      throw new AppError(
        'VALIDATION_FAILED',
        'No row in this file can be imported yet. Fix the problems and try again.'
      );
    }
    const rows = ready.map((row) => ({
      line: row.line,
      address: row.address,
      displayName: row.displayName,
      signature: row.signature,
      server: row.server,
      secretSealed: row.password ? sealSecret(row.password, this.secretKey) : undefined,
      result: 'queued' as const,
    }));
    const created = await this.db.mailboxImport.create({
      data: { workspaceId: workspace.id, createdBy: userId, rows },
    });
    await this.queue.add('run', { importId: created.id, workspaceId: workspace.id, userId });
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'mailbox.import_started',
      targetId: created.id,
      details: { rows: rows.length },
      requestId,
    });
    return this.get(workspace, created.id);
  }

  async get(workspace: ActiveWorkspace, importId: string) {
    const found = await this.db.mailboxImport.findFirst({ where: { id: importId, workspaceId: workspace.id } });
    if (!found) throw new AppError('NOT_FOUND');
    const counts: Partial<Record<ImportRowResult, number>> = {};
    for (const row of found.rows) counts[row.result] = (counts[row.result] ?? 0) + 1;
    return {
      id: found.id,
      status: found.status,
      counts,
      rows: found.rows.map((row) => ({
        line: row.line,
        address: row.address,
        result: row.result,
        reason: row.reason,
        mailboxId: row.mailboxId,
      })),
    };
  }

  /** Runs in the engine. Safe to run twice: rows that already finished are skipped. */
  async run(job: ImportJob): Promise<void> {
    const workspaceId = job.workspaceId;
    // The rows column holds each row's sealed password too, so it comes back with the rows.
    const found = await this.db.mailboxImport.findFirst({ where: { id: job.importId, workspaceId } });
    if (!found || found.status === 'finished') return;

    // The import route already required owner or admin; the services below check workspace, not role.
    const workspace = { id: workspaceId, role: 'admin' as const };
    const pending = found.rows.filter((row) => row.result === 'queued');
    for (let start = 0; start < pending.length; start += CONCURRENCY) {
      await Promise.all(
        pending.slice(start, start + CONCURRENCY).map((row) => this.runRow(found.id, workspace, job.userId, row))
      );
    }
    await this.db.mailboxImport.updateMany({
      where: { id: found.id, workspaceId },
      data: { status: 'finished', finishedAt: new Date() },
    });
  }

  private async runRow(importId: string, workspace: ActiveWorkspace, userId: string, row: ImportRow) {
    const connected = await this.connectRow(workspace, userId, row);
    const outcome =
      connected.mailboxId && row.signature
        ? await this.saveSignature(workspace, userId, connected, row.signature)
        : connected;
    // The password is removed in the same write that records the result, so it never outlives its row.
    // Rows run eight at a time, so the one row is changed inside a single statement: a read-modify-write of the whole
    // array would let two rows undo each other.
    const patch = JSON.stringify({ result: outcome.result, reason: outcome.reason, mailboxId: outcome.mailboxId });
    await this.db.$executeRaw`UPDATE "mailbox_imports" SET "rows" = (
        SELECT COALESCE(jsonb_agg(
          CASE WHEN item->>'line' = ${String(row.line)}
            THEN (item - 'secretSealed' - 'reason' - 'mailboxId') || ${patch}::jsonb
            ELSE item END
          ORDER BY position), '[]'::jsonb)
        FROM jsonb_array_elements("rows") WITH ORDINALITY AS rows_of(item, position)
      ), "updatedAt" = now()
      WHERE "id" = ${importId}::uuid AND "workspaceId" = ${workspace.id}::uuid`;
  }

  // The inbox is connected either way; a signature we cannot save is only noted on its row.
  private async saveSignature(workspace: ActiveWorkspace, userId: string, outcome: RowOutcome, signature: string) {
    if (!outcome.mailboxId) return outcome;
    try {
      const html = textToSignatureHtml(signature);
      await this.signatures.save(workspace, userId, outcome.mailboxId, { html, append: true });
      return outcome;
    } catch (error) {
      const why = error instanceof AppError ? error.message : 'Something went wrong on our side.';
      return { ...outcome, reason: `Connected, but its signature was not saved: ${why}` };
    }
  }

  private async connectRow(workspace: ActiveWorkspace, userId: string, row: ImportRow): Promise<RowOutcome> {
    try {
      // A company grant covers its domain: no password needed, whatever the row says.
      const grant = await this.grants.activeGrantFor(workspace, row.address);
      if (grant) {
        const picked = await this.grants.connectOne(workspace, userId, grant, row.address, undefined, row.displayName);
        return picked.result === 'connected'
          ? { result: 'connected', mailboxId: picked.mailbox?.id }
          : { result: 'failed', reason: picked.reason };
      }

      const provider = await detectProvider(row.address);
      if (provider === 'microsoft') {
        return { result: 'needs_sign_in', reason: 'Microsoft inboxes connect with "Sign in with Microsoft".' };
      }
      if (!row.secretSealed) {
        const what = provider === 'google' ? 'Google app password' : 'password';
        return { result: 'failed', reason: `Add the ${what} for this inbox.` };
      }

      const password = openSecret(row.secretSealed, this.secretKey);
      const mailbox =
        provider === 'google'
          ? await this.mailboxes.connectAppPassword(workspace, userId, {
              address: row.address,
              appPassword: password,
              displayName: row.displayName,
            })
          : await this.mailboxes.connectServer(workspace, userId, {
              address: row.address,
              password,
              displayName: row.displayName,
              server: row.server,
            });
      return { result: 'connected', mailboxId: mailbox.id };
    } catch (error) {
      if (error instanceof AppError && error.code === 'MAILBOX_ALREADY_CONNECTED') {
        return { result: 'duplicate', reason: error.message };
      }
      if (error instanceof AppError && error.code === 'MAILBOX_SERVER_SETTINGS_NEEDED') {
        return {
          result: 'unsupported',
          reason: 'We do not know this provider. Add imap_host and smtp_host columns, or connect it on its own.',
        };
      }
      return {
        result: 'failed',
        reason: error instanceof AppError ? error.message : 'Something went wrong on our side.',
      };
    }
  }
}
