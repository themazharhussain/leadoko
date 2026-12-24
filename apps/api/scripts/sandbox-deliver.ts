import {
  isSandboxAddress,
  MAILPIT_API,
  SANDBOX_IMAP_PORT,
  SANDBOX_PASSWORD,
  type SandboxKnobs,
  sandboxBounceFor,
  sandboxBounceMessage,
  sandboxFolderFor,
} from '@leadoko/application-generic/sandbox/sandbox-mail';
import { ImapFlow } from 'imapflow';

// Script: plays the internet for the local mail sandbox (docs/sandbox.md). Every few seconds it takes the new mail
// Mailpit caught and files it into each .test recipient's Dovecot inbox, or Junk at the seed's share, then marks it
// read in Mailpit so it is delivered once. Mail to any other address stays in Mailpit and goes nowhere.
// Usage: npm run script -- sandbox-deliver [--junk 0.3] [--bounce 0.05]. --junk files that share of all mail into
// Junk; --bounce sends that share back to the sender as a bounce instead (half "blocked by Spamhaus", half "no such
// user"), to test the health rules (docs/sandbox.md). Ctrl-C stops it. It touches no database.

type MailpitAddress = { Address: string };
type MailpitSummary = {
  ID: string;
  MessageID: string;
  Subject: string;
  From: MailpitAddress | null;
  To: MailpitAddress[] | null;
  Cc: MailpitAddress[] | null;
  Bcc: MailpitAddress[] | null;
};

const POLL_MS = 5_000;
const print = (line: string) => process.stdout.write(`${line}\n`);
const share = (flag: string): number | undefined => {
  const at = process.argv.indexOf(flag);
  const value = at > 0 ? Number(process.argv[at + 1]) : Number.NaN;
  return value >= 0 && value <= 1 ? value : undefined;
};
const knobs: SandboxKnobs = { junkShare: share('--junk'), bounceShare: share('--bounce') };

async function mailpit<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${MAILPIT_API}${path}`, init);
  if (!response.ok) throw new Error(`Mailpit ${path}: ${response.status}`);
  // Lists come back as JSON; a raw message and a plain "ok" come back as text.
  const json = response.headers.get('content-type')?.includes('application/json');
  return (json ? response.json() : response.text()) as Promise<T>;
}

async function fileInto(recipient: string, folder: string, raw: string): Promise<void> {
  const client = new ImapFlow({
    host: '127.0.0.1',
    port: SANDBOX_IMAP_PORT,
    secure: false,
    doSTARTTLS: true,
    tls: { rejectUnauthorized: false },
    auth: { user: recipient, pass: SANDBOX_PASSWORD },
    logger: false,
  });
  await client.connect();
  try {
    await client.append(folder, raw);
  } finally {
    await client.logout();
  }
}

async function deliverNew(): Promise<void> {
  const { messages } = await mailpit<{ messages: MailpitSummary[] }>('/search?query=is:unread&limit=50');
  for (const message of messages) {
    // Mailpit gives null, not an empty list, when a header is absent.
    const recipients = [...(message.To ?? []), ...(message.Cc ?? []), ...(message.Bcc ?? [])].map((r) =>
      r.Address.toLowerCase()
    );
    const raw = await mailpit<string>(`/message/${message.ID}/raw`);
    for (const recipient of recipients) {
      if (!isSandboxAddress(recipient)) {
        print(`kept in Mailpit, not a sandbox address: ${recipient}`);
        continue;
      }
      // Mailpit lists the Message-ID without its angle brackets.
      const messageId = `<${message.MessageID}>`;
      const sender = message.From?.Address.toLowerCase();
      const bounce = sender && isSandboxAddress(sender) ? sandboxBounceFor(recipient, messageId, knobs) : null;
      if (sender && bounce) {
        const report = { sender, recipient, messageId, subject: message.Subject, why: bounce, at: new Date() };
        await fileInto(sender, 'INBOX', sandboxBounceMessage(report));
        print(`bounced (${bounce}) back to ${sender}: ${recipient}`);
        continue;
      }
      const folder = sandboxFolderFor(recipient, messageId, knobs);
      await fileInto(recipient, folder, raw);
      print(`delivered ${folder === 'Junk' ? 'to Junk' : 'to inbox'}: ${recipient}`);
    }
    await mailpit('/messages', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ IDs: [message.ID], Read: true }),
    });
  }
}

print(`Delivering from Mailpit to Dovecot every ${POLL_MS / 1000}s ${JSON.stringify(knobs)}. Ctrl-C stops.`);
for (;;) {
  // One failed round (Mailpit or Dovecot restarting) is tried again next round; nothing is marked read until filed.
  await deliverNew().catch((error: unknown) => print(`not delivered this round: ${(error as Error).message}`));
  await new Promise((resolve) => setTimeout(resolve, POLL_MS));
}
