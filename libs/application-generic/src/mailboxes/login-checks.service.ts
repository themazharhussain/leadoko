import { DB, type Db, type Mailbox } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { type SecretKey, secretKeyFromBase64 } from '../crypto/secrets.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { microsoftApp } from './connect-methods.js';
import { verifyGmailAppPassword } from './google/app-password.js';
import { fromMailServer } from './imap/server-input.js';
import { verifyMailLogin } from './imap/verify-login.js';
import type { MAILBOX_KINDS } from './mailbox.schema.js';
import { openMailboxSecret, sealMailboxSecret } from './mailbox-secret.js';
import { ReconnectNeededError, refreshAccessToken } from './microsoft/microsoft-signin.js';
import { restoredStatus } from './restored-status.js';

// Inboxes are logged in to a few at a time, so no provider sees a burst from us.
const CONCURRENCY = 8;

// A refused login: the password was changed or the access revoked. Anything else (timeouts, a server down) says
// nothing about the login, so it changes nothing.
const LOGIN_REFUSED = new Set(['MAILBOX_WRONG_PASSWORD', 'MAILBOX_WRONG_APP_PASSWORD', 'MAILBOX_NOT_APP_PASSWORD']);
// Microsoft's answers that mean the sign-in itself is gone (revoked, password reset, consent removed). Others,
// such as temporarily_unavailable, are a bad moment on Microsoft's side.
const MICROSOFT_REVOKED = new Set(['invalid_grant', 'interaction_required', 'consent_required', 'unauthorized_client']);

type MailboxDoc = Mailbox;
type Outcome = 'works' | 'refused' | 'revoked' | 'unclear';

/**
 * Finds inboxes whose own login stopped working and marks them "reconnect" (docs/connect.md, Reconnect needed).
 * Inboxes connected through a company grant have no login of their own; the hourly grant check covers them.
 */
@Injectable()
export class LoginChecksService {
  private readonly logger = new Logger(LoginChecksService.name);
  private readonly secretKey: SecretKey;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {
    this.secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
  }

  async checkAll(): Promise<void> {
    const mailboxes = await acrossWorkspaces('regular login check of every inbox with its own login', () =>
      this.db.mailbox.findMany({
        where: { auth: { in: ['app_password', 'password', 'oauth'] } },
        omit: { secretSealed: false },
      })
    );
    for (let start = 0; start < mailboxes.length; start += CONCURRENCY) {
      await Promise.all(mailboxes.slice(start, start + CONCURRENCY).map((mailbox) => this.checkOne(mailbox)));
    }
  }

  private async checkOne(mailbox: MailboxDoc): Promise<void> {
    const outcome = await this.tryLogin(mailbox).catch((error: unknown) => {
      this.logger.error({ err: error, mailboxId: mailbox.id }, 'Login check failed');
      return 'unclear' as const;
    });
    const where = { id: mailbox.id, workspaceId: mailbox.workspaceId };

    if (outcome === 'works') {
      if (!mailbox.authFailingSince && mailbox.status !== 'reconnect') return;
      // A returning inbox lands where its kind belongs: a seed is ready again, a client waits for warm-up.
      await this.db.mailbox.updateMany({
        where,
        data: {
          status:
            mailbox.status === 'reconnect'
              ? restoredStatus(mailbox.kind as (typeof MAILBOX_KINDS)[number])
              : mailbox.status,
          authFailingSince: null,
        },
      });
      this.logger.log({ mailboxId: mailbox.id }, 'Inbox login works again');
      return;
    }
    if (outcome === 'unclear') return;

    // A password refused once can be the provider having a bad moment, so it takes two checks in a row.
    // Microsoft saying the sign-in was revoked is definite, so that one counts at once.
    const definite = outcome === 'revoked' || Boolean(mailbox.authFailingSince);
    await this.db.mailbox.updateMany({
      where,
      data: {
        authFailingSince: mailbox.authFailingSince ?? new Date(),
        ...(definite ? { status: 'reconnect' } : {}),
      },
    });
    if (definite && mailbox.status !== 'reconnect') {
      this.logger.warn({ mailboxId: mailbox.id, outcome }, 'Inbox needs reconnecting');
    }
  }

  private async tryLogin(mailbox: MailboxDoc): Promise<Outcome> {
    if (!mailbox.secretSealed) return 'unclear';
    const secret = openMailboxSecret(mailbox.secretSealed, this.secretKey);
    try {
      if (secret.kind === 'microsoft_oauth') {
        const app = microsoftApp(this.config);
        if (!app) return 'unclear';
        const tokens = await refreshAccessToken(app, secret.refreshToken);
        // Microsoft may hand out a new refresh token; keep it, or the stored one eventually stops working.
        if (tokens.refreshToken !== secret.refreshToken) {
          await this.db.mailbox.updateMany({
            where: { id: mailbox.id, workspaceId: mailbox.workspaceId },
            data: {
              secretSealed: sealMailboxSecret(
                { kind: 'microsoft_oauth', refreshToken: tokens.refreshToken },
                this.secretKey
              ),
            },
          });
        }
        return 'works';
      }
      if (secret.kind === 'app_password') {
        await verifyGmailAppPassword(mailbox.address, secret.password);
        return 'works';
      }
      if (!mailbox.server) return 'unclear';
      await verifyMailLogin(fromMailServer(mailbox.server), {
        imapUser: mailbox.server.username,
        imapPassword: secret.imapPassword,
        smtpUser: mailbox.server.smtpUsername ?? mailbox.server.username,
        smtpPassword: secret.smtpPassword,
      });
      return 'works';
    } catch (error) {
      if (error instanceof ReconnectNeededError && MICROSOFT_REVOKED.has(error.message)) return 'revoked';
      if (error instanceof AppError && LOGIN_REFUSED.has(error.code)) return 'refused';
      this.logger.warn(
        { mailboxId: mailbox.id, reason: error instanceof AppError ? error.code : String(error) },
        'Login check inconclusive'
      );
      return 'unclear';
    }
  }
}
