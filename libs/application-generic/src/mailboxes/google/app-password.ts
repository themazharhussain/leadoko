import { AppError } from '../../errors/error-codes.js';
import { PRESETS } from '../imap/mail-servers.js';
import { verifyMailLogin } from '../imap/verify-login.js';

const APP_PASSWORD = /^[a-z]{16}$/;

/** Google shows app passwords as "abcd efgh ijkl mnop"; people paste them with spaces or in capitals. */
export function normalizeAppPassword(input: string): string | null {
  const password = input.replace(/\s+/g, '').toLowerCase();
  return APP_PASSWORD.test(password) ? password : null;
}

/** Logs in to Gmail over IMAP and SMTP with an app password, then logs out. Nothing is read or sent. */
export async function verifyGmailAppPassword(address: string, appPassword: string): Promise<void> {
  try {
    await verifyMailLogin(PRESETS.gmail, {
      imapUser: address,
      imapPassword: appPassword,
      smtpUser: address,
      smtpPassword: appPassword,
    });
  } catch (error) {
    // For Gmail a refused login always means the app password, so say that rather than "password".
    if (error instanceof AppError && error.code === 'MAILBOX_WRONG_PASSWORD') {
      throw new AppError('MAILBOX_WRONG_APP_PASSWORD');
    }
    throw error;
  }
}
