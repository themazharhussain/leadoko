import { ImapFlow, type Logger, type MessageStructureObject } from 'imapflow';
import { mailHostRules } from '../../mailboxes/imap/mail-host-rules.js';
import type { Security } from '../../mailboxes/imap/mail-servers.js';
import { SendFailure } from '../../sending/send-errors.js';
import { IMAP_CONNECT_TIMEOUT_MS, IMAP_SOCKET_TIMEOUT_MS } from '../limits.js';
import type { ImapFolderInfo } from '../placement.js';

// One IMAP conversation for reading, narrowed to the few commands we use, so the reader is tested against a fake
// and every request we make to a customer's server is visible here. Folders are opened read-only (EXAMINE) and
// headers are fetched with BODY.PEEK, so reading never marks anything as read.

export type ImapTarget = {
  // The checked public address we connect to (libs/application-generic/src/mailboxes/imap/public-host.ts).
  address: string;
  // The server's name, which its certificate is checked against.
  host: string;
  port: number;
  security: Security;
  user: string;
  pass: string;
};

export type ImapHeaderFetch = {
  uid: number;
  headers?: Buffer;
  envelope?: { subject?: string; messageId?: string; inReplyTo?: string; from?: { address?: string }[] };
  internalDate?: Date | string;
  // OBJECTID EMAILID or Gmail's X-GM-MSGID: stays the same when the message moves folder.
  emailId?: string;
  threadId?: string;
};

export type ImapSession = {
  listFolders(): Promise<ImapFolderInfo[]>;
  openFolder(path: string): Promise<{ uidValidity: string; uidNext: number }>;
  // UID SEARCH SINCE in the open folder; undefined when the server refuses the search (NO or BAD).
  searchSince(day: Date): Promise<number[] | undefined>;
  fetchHeaders(firstUid: number, lastUid: number, headerNames: readonly string[]): Promise<ImapHeaderFetch[]>;
  // The first bytes of the raw message, for finding the original Message-ID in a bounce.
  fetchStart(uid: number, maxBytes: number): Promise<string | undefined>;
  // The first text/plain part, decoded, cut at maxBytes.
  fetchPlainText(uid: number, maxBytes: number): Promise<string | undefined>;
  close(): Promise<void>;
};

export type OpenImapSession = (target: ImapTarget) => Promise<ImapSession>;

export const openImapFlowSession: OpenImapSession = async (target) =>
  new ImapFlowSession(await connectImapFlow(target));

/**
 * A logged-in imapflow client, shared by reading and the seed actions. `logger` sees imapflow's own entries; we pass
 * one only to keep a refused command's server words, never to log anything.
 */
export async function connectImapFlow(target: ImapTarget, logger: Logger | false = false): Promise<ImapFlow> {
  const client = new ImapFlow({
    host: target.address,
    servername: target.host,
    port: target.port,
    secure: target.security === 'tls',
    // On a STARTTLS port the upgrade is required: the password is never sent unencrypted.
    doSTARTTLS: target.security === 'starttls' ? true : undefined,
    tls: { rejectUnauthorized: mailHostRules().checkCertificates },
    auth: { user: target.user, pass: target.pass },
    logger,
    disableAutoIdle: true,
    connectionTimeout: IMAP_CONNECT_TIMEOUT_MS,
    greetingTimeout: IMAP_CONNECT_TIMEOUT_MS,
    socketTimeout: IMAP_SOCKET_TIMEOUT_MS,
  });
  // A connection that fails later emits 'error'; without a listener that would crash the process.
  client.on('error', () => {});
  try {
    await client.connect();
  } catch (error) {
    client.close();
    throw classifyImapError(error);
  }
  return client;
}

/** An IMAP failure as a SendFailure: a refused login stops the mailbox, anything else is retried later. */
export function classifyImapError(error: unknown): SendFailure {
  if (error instanceof SendFailure) return error;
  const imap = (error ?? {}) as {
    authenticationFailed?: boolean;
    responseText?: string;
    code?: string;
    message?: string;
  };
  const text = imap.responseText ?? imap.code ?? imap.message ?? 'unknown';
  if (imap.authenticationFailed || /AUTHENTICATIONFAILED/i.test(text)) {
    return new SendFailure('auth_failed', 'IMAP login refused', text);
  }
  return new SendFailure('not_sent', 'IMAP read failed', text);
}

class ImapFlowSession implements ImapSession {
  constructor(private readonly client: ImapFlow) {}

  async listFolders(): Promise<ImapFolderInfo[]> {
    const folders = await this.run(() => this.client.list());
    return folders.map((folder) => ({ path: folder.path, specialUse: folder.specialUse }));
  }

  async openFolder(path: string) {
    const opened = await this.run(() => this.client.mailboxOpen(path, { readOnly: true }));
    if (opened.uidNext) return { uidValidity: String(opened.uidValidity), uidNext: opened.uidNext };
    // A few servers leave UIDNEXT out of the EXAMINE reply; STATUS asks for it by name.
    const status = await this.run(() => this.client.status(path, { uidNext: true }));
    const uidNext = status ? status.uidNext : undefined;
    if (!uidNext) throw new SendFailure('not_sent', 'IMAP server gave no UIDNEXT', path);
    return { uidValidity: String(opened.uidValidity), uidNext };
  }

  async searchSince(day: Date): Promise<number[] | undefined> {
    // imapflow answers a NO or BAD with false and throws only when the connection failed.
    const found = await this.run(() => this.client.search({ since: day }, { uid: true }));
    return Array.isArray(found) ? found : undefined;
  }

  async fetchHeaders(firstUid: number, lastUid: number, headerNames: readonly string[]) {
    const range = `${firstUid}:${lastUid}`;
    const query = { uid: true, envelope: true, internalDate: true, headers: [...headerNames] };
    const messages = await this.run(() => this.client.fetchAll(range, query, { uid: true }));
    return messages.map((message) => ({
      uid: message.uid,
      headers: message.headers,
      envelope: message.envelope,
      internalDate: message.internalDate,
      emailId: message.emailId,
      threadId: message.threadId,
    }));
  }

  async fetchStart(uid: number, maxBytes: number): Promise<string | undefined> {
    const message = await this.run(() =>
      this.client.fetchOne(String(uid), { source: { maxLength: maxBytes } }, { uid: true })
    );
    return message ? message.source?.toString('utf8') : undefined;
  }

  async fetchPlainText(uid: number, maxBytes: number): Promise<string | undefined> {
    const message = await this.run(() => this.client.fetchOne(String(uid), { bodyStructure: true }, { uid: true }));
    const part = message ? plainTextPart(message.bodyStructure) : undefined;
    if (!part) return undefined;
    const download = await this.run(() => this.client.download(String(uid), part, { uid: true, maxBytes }));
    if (!download.content) return undefined;
    const chunks: Buffer[] = [];
    for await (const chunk of download.content) chunks.push(Buffer.from(chunk as Uint8Array));
    return Buffer.concat(chunks).subarray(0, maxBytes).toString('utf8');
  }

  async close(): Promise<void> {
    await this.client.logout().catch(() => this.client.close());
  }

  private async run<T>(command: () => Promise<T>): Promise<T> {
    try {
      return await command();
    } catch (error) {
      throw classifyImapError(error);
    }
  }
}

// A single-part message's text is part "1"; in a multipart one, the first text/plain leaf.
function plainTextPart(node: MessageStructureObject | undefined): string | undefined {
  if (!node) return undefined;
  if (node.type === 'text/plain') return node.part ?? '1';
  for (const child of node.childNodes ?? []) {
    const part = plainTextPart(child);
    if (part) return part;
  }
  return undefined;
}
