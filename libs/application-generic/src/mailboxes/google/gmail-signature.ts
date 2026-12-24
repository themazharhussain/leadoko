import { AppError } from '../../errors/error-codes.js';

// Gmail keeps each person's signature on their send-as addresses (users.settings.sendAs), readable with
// gmail.settings.basic, which only the Google whole-company connection has (docs/signature.md, Importing from Gmail).

const SEND_AS = 'https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs';

export type SendAs = { sendAsEmail?: string; signature?: string; isDefault?: boolean; isPrimary?: boolean };

/** The signature of the address we send as, or else of the default or primary address; '' when Gmail has none. */
export function pickGmailSignature(rows: SendAs[], address: string): string {
  const wanted = address.trim().toLowerCase();
  const own = rows.find((row) => row.sendAsEmail?.trim().toLowerCase() === wanted);
  const chosen = own ?? rows.find((row) => row.isDefault) ?? rows.find((row) => row.isPrimary);
  return chosen?.signature?.trim() ?? '';
}

/** Reads the person's Gmail signature with a token acting as them. Reads settings only, never a message. */
export async function readGmailSignature(token: string, address: string, fetcher: typeof fetch = fetch) {
  const response = await fetcher(SEND_AS, { headers: { authorization: `Bearer ${token}` } });
  if (response.status === 401 || response.status === 403) throw new AppError('GRANT_NOT_APPROVED');
  if (!response.ok) throw new AppError('MAILBOX_SERVER_UNREACHABLE');
  const reply = (await response.json()) as { sendAs?: SendAs[] };
  return pickGmailSignature(reply.sendAs ?? [], address);
}
