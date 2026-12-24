import { z } from 'zod';
import { openSecret, type SecretKey, sealSecret } from '../crypto/secrets.js';

// Everything secret about one mailbox, sealed as a single value in mailboxes.secretSealed.
// Grant mailboxes have none: they act through their company's grant.
const mailboxSecret = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('app_password'), password: z.string() }),
  z.object({ kind: z.literal('microsoft_oauth'), refreshToken: z.string() }),
  // Other providers. Usually both passwords are the same; a few hosts use a separate SMTP login.
  z.object({ kind: z.literal('server_password'), imapPassword: z.string(), smtpPassword: z.string() }),
]);

export type MailboxSecret = z.infer<typeof mailboxSecret>;

export function sealMailboxSecret(secret: MailboxSecret, key: SecretKey): string {
  return sealSecret(JSON.stringify(secret), key);
}

/** Opens and checks a sealed secret. A value that is not one of the shapes above is refused, not guessed at. */
export function openMailboxSecret(sealed: string, key: SecretKey): MailboxSecret {
  return mailboxSecret.parse(JSON.parse(openSecret(sealed, key)));
}
