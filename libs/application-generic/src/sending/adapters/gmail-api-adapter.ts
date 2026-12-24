import { delegatedClient } from '../../mailboxes/google/google-workspace.js';
import { buildRawMessage } from '../compose.js';
import type { OutboundEmail, SentEmail } from '../outbound-email.js';
import { classifyTokenError, SendFailure } from '../send-errors.js';
import type { MailAdapter, SendContext } from './adapter.js';
import { callProvider, type Fetch, stringField } from './http-call.js';

// Google whole company (docs/sending.md, Gmail API): we act as the person through the company's domain-wide
// delegation and send with users.messages.send. No password is stored for these mailboxes.

const GMAIL_MESSAGES = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';

export type GmailApiDeps = {
  // An access token acting as this address. Throws a SendFailure when it cannot get one.
  accessToken: (address: string) => Promise<string>;
  fetch: Fetch;
};

export function createGmailApiAdapter(deps: GmailApiDeps): MailAdapter {
  return {
    async send(context: SendContext, email: OutboundEmail, messageId: string): Promise<SentEmail> {
      const token = await deps.accessToken(context.mailbox.address);
      const raw = await buildRawMessage(context.mailbox.address, email, messageId);
      const threadId = email.replyTo?.gmailThreadId;
      const sent = await callProvider(
        deps.fetch,
        {
          method: 'POST',
          url: `${GMAIL_MESSAGES}/send`,
          token,
          body: { raw: raw.toString('base64url'), ...(threadId ? { threadId } : {}) },
        },
        'send'
      );
      const providerMessageId = stringField(sent, 'id') ?? '';
      const delivered = providerMessageId ? await readMessageId(deps.fetch, token, providerMessageId) : undefined;
      return { messageId: delivered ?? messageId, providerMessageId, threadId: stringField(sent, 'threadId') };
    },
  };
}

/** The real delegated token, from our service account key, acting as `subject`. */
export function delegatedTokenSource(keyFile: string | undefined): GmailApiDeps['accessToken'] {
  return async (subject) => {
    if (!keyFile) throw new SendFailure('not_sent', 'Google whole-company sending is not configured');
    // Google refuses unless the admin authorised exactly our scopes; gmail.modify includes sending.
    try {
      const { token } = await delegatedClient(keyFile, subject).getAccessToken();
      if (!token) throw new SendFailure('not_sent', 'Google returned no token');
      return token;
    } catch (error) {
      if (error instanceof SendFailure) throw error;
      const reply = (error as { response?: { data?: { error?: string } } }).response?.data;
      throw classifyTokenError(reply?.error);
    }
  };
}

// Gmail keeps the Message-ID we set, but its own record is the one a reply will name, so it is read back once.
// The email has already gone, so a failure here only falls back to the id we minted.
async function readMessageId(fetcher: Fetch, token: string, gmailId: string): Promise<string | undefined> {
  try {
    const url = `${GMAIL_MESSAGES}/${encodeURIComponent(gmailId)}?format=metadata&metadataHeaders=Message-ID`;
    const message = await callProvider(fetcher, { method: 'GET', url, token }, 'before_send');
    const headers = (message.payload as { headers?: { name?: string; value?: string }[] } | undefined)?.headers;
    return headers?.find((header) => header.name?.toLowerCase() === 'message-id')?.value;
  } catch {
    return undefined;
  }
}
