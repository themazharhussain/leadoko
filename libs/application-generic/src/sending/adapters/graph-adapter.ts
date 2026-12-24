import type { OutboundEmail, SentEmail } from '../outbound-email.js';
import { SendFailure } from '../send-errors.js';
import type { MailAdapter, SendContext } from './adapter.js';
import { type GraphTokens, graphAccessFor } from './graph-tokens.js';
import { callProvider, type Fetch, stringField } from './http-call.js';

// Microsoft one mailbox and Microsoft whole company (docs/sending.md, Microsoft Graph). The email is created as a
// draft and then sent, so we hold its ids before the send call; a reply is created from the parent message, which
// is the only way Outlook files it in the same conversation.

// Immutable ids stay the same when the draft moves to Sent Items, so the id we store still finds the email later.
const IMMUTABLE_IDS = { prefer: 'IdType="ImmutableId"' };

export type GraphDeps = { tokens: GraphTokens; fetch: Fetch };

type Draft = { id: string; conversationId?: string; internetMessageId?: string };

export function createGraphAdapter(deps: GraphDeps): MailAdapter {
  return {
    async send(context: SendContext, email: OutboundEmail): Promise<SentEmail> {
      const { token, base } = await graphAccessFor(context, deps.tokens);
      const draft = await createDraft(deps.fetch, token, base, email);
      if (draft.internetMessageId) await context.recordMessageId(draft.internetMessageId);

      await callProvider(
        deps.fetch,
        { method: 'POST', url: `${base}/messages/${encodeURIComponent(draft.id)}/send`, token, headers: IMMUTABLE_IDS },
        'send'
      );
      return { messageId: draft.internetMessageId ?? '', providerMessageId: draft.id, threadId: draft.conversationId };
    },
  };
}

async function createDraft(fetcher: Fetch, token: string, base: string, email: OutboundEmail): Promise<Draft> {
  const parentId = email.replyTo?.graphMessageId;
  // Without the parent's Graph id Outlook would start a new conversation, which a reply must never do.
  if (email.replyTo && !parentId) throw new SendFailure('rejected', 'Reply has no Graph parent id');

  const message = graphMessage(email);
  const reply = parentId
    ? await callProvider(
        fetcher,
        {
          method: 'POST',
          url: `${base}/messages/${encodeURIComponent(parentId)}/createReply`,
          token,
          body: { message },
          headers: IMMUTABLE_IDS,
        },
        'before_send'
      )
    : await callProvider(
        fetcher,
        {
          method: 'POST',
          url: `${base}/messages`,
          token,
          body: { subject: email.subject, ...message },
          headers: IMMUTABLE_IDS,
        },
        'before_send'
      );
  const id = stringField(reply, 'id');
  if (!id) throw new SendFailure('not_sent', 'Graph created no draft');
  return {
    id,
    conversationId: stringField(reply, 'conversationId'),
    internetMessageId: stringField(reply, 'internetMessageId'),
  };
}

// The parts shared by a new email and a reply. createReply sets its own "RE:" subject from the parent.
function graphMessage(email: OutboundEmail) {
  // Graph accepts only X- headers here; the standard ones (List-Unsubscribe) are left out rather than refused.
  const headers = Object.entries(email.headers ?? {})
    .filter(([name]) => /^x-/i.test(name))
    .map(([name, value]) => ({ name, value }));
  return {
    body: email.html ? { contentType: 'HTML', content: email.html } : { contentType: 'Text', content: email.text },
    toRecipients: [{ emailAddress: { address: email.to } }],
    ...(headers.length ? { internetMessageHeaders: headers } : {}),
  };
}
