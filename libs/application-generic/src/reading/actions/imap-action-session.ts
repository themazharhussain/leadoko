import type { ImapFlow, Logger } from 'imapflow';
import { SendFailure } from '../../sending/send-errors.js';
import { parseHeaderBlock, REF_CODE_HEADER } from '../headers.js';
import type { ImapFolderInfo } from '../placement.js';
import { classifyImapError, connectImapFlow, type ImapTarget } from '../readers/imap-session.js';

// One IMAP conversation for seed actions, narrowed to the commands they use, so the logic is tested against a fake
// and every change we make on a customer's server is visible here. Unlike reading, folders are opened read-write,
// and every command names one UID: nothing here can touch more than the message it was given.

/** What a UID holds right now: our hidden header (if any), whether it is read, and whether it is flagged. */
export type ImapMessageState = { refCode?: string; seen: boolean; flagged: boolean };

export type ImapActionSession = {
  has(capability: 'MOVE' | 'UIDPLUS'): boolean;
  listFolders(): Promise<ImapFolderInfo[]>;
  openFolder(path: string): Promise<void>;
  inspect(uid: number): Promise<ImapMessageState | undefined>;
  // UIDs whose header contains this value (IMAP HEADER search is a substring match, so callers check each one).
  searchHeader(name: string, value: string): Promise<number[]>;
  // UID MOVE / UID COPY. The message's UID in the destination when the server says (COPYUID), else undefined.
  move(uid: number, destination: string): Promise<number | undefined>;
  copy(uid: number, destination: string): Promise<number | undefined>;
  addFlags(uid: number, flags: string[]): Promise<void>;
  // UID EXPUNGE of this one UID. Only with UIDPLUS: a plain EXPUNGE would remove every \Deleted message in the folder.
  expungeUid(uid: number): Promise<void>;
  createFolder(name: string): Promise<string>;
  close(): Promise<void>;
};

export type OpenImapActionSession = (target: ImapTarget) => Promise<ImapActionSession>;

export const openImapFlowActionSession: OpenImapActionSession = async (target) => {
  const refusals = new RefusalLog();
  return new ImapFlowActionSession(await connectImapFlow(target, refusals.logger()), refusals);
};

/** imapflow answers a refused command with false and logs the error; this keeps the server's words of the last one. */
export class RefusalLog {
  last?: string;

  logger(): Logger {
    const ignore = () => {};
    return {
      trace: ignore,
      debug: ignore,
      info: ignore,
      warn: (entry: { err?: { responseText?: unknown; response?: unknown } }) => {
        const text = entry?.err?.responseText ?? entry?.err?.response;
        if (typeof text === 'string') this.last = text;
      },
      error: ignore,
    };
  }

  take(): string | undefined {
    const text = this.last;
    this.last = undefined;
    return text;
  }
}

export class ImapFlowActionSession implements ImapActionSession {
  constructor(
    private readonly client: ImapFlow,
    private readonly refusals: RefusalLog
  ) {}

  has(capability: 'MOVE' | 'UIDPLUS'): boolean {
    return Boolean(this.client.capabilities.get(capability));
  }

  async listFolders(): Promise<ImapFolderInfo[]> {
    const folders = await this.run(() => this.client.list());
    return folders.map((folder) => ({ path: folder.path, specialUse: folder.specialUse }));
  }

  async openFolder(path: string): Promise<void> {
    await this.run(() => this.client.mailboxOpen(path, { readOnly: false }));
  }

  async inspect(uid: number): Promise<ImapMessageState | undefined> {
    const query = { uid: true, flags: true, headers: [REF_CODE_HEADER] };
    const message = await this.run(() => this.client.fetchOne(String(uid), query, { uid: true }));
    if (!message || message.uid !== uid) return undefined;
    const refCode = parseHeaderBlock(message.headers?.toString('utf8') ?? '')(REF_CODE_HEADER);
    return { refCode, seen: message.flags?.has('\\Seen') ?? false, flagged: message.flags?.has('\\Flagged') ?? false };
  }

  async searchHeader(name: string, value: string): Promise<number[]> {
    const found = await this.run(() => this.client.search({ header: { [name]: value } }, { uid: true }));
    // A server that refuses the search is treated as finding nothing; the caller tries its other way.
    return Array.isArray(found) ? found : [];
  }

  async move(uid: number, destination: string): Promise<number | undefined> {
    // imapflow emulates a missing MOVE with a folder-wide EXPUNGE, so it is only ever asked when MOVE exists.
    if (!this.has('MOVE')) throw new SendFailure('rejected', 'IMAP server has no MOVE');
    const moved = await this.run(() => this.client.messageMove(String(uid), destination, { uid: true }));
    if (!moved) throw this.refused('IMAP MOVE refused');
    return moved.uidMap?.get(uid);
  }

  async copy(uid: number, destination: string): Promise<number | undefined> {
    const copied = await this.run(() => this.client.messageCopy(String(uid), destination, { uid: true }));
    if (!copied) throw this.refused('IMAP COPY refused');
    return copied.uidMap?.get(uid);
  }

  async addFlags(uid: number, flags: string[]): Promise<void> {
    const stored = await this.run(() => this.client.messageFlagsAdd(String(uid), flags, { uid: true }));
    if (!stored) throw this.refused('IMAP STORE refused');
  }

  async expungeUid(uid: number): Promise<void> {
    if (!this.has('UIDPLUS')) throw new SendFailure('rejected', 'IMAP server has no UID EXPUNGE');
    const removed = await this.run(() => this.client.messageDelete(String(uid), { uid: true }));
    if (!removed) throw this.refused('IMAP UID EXPUNGE refused');
  }

  async createFolder(name: string): Promise<string> {
    const created = await this.run(() => this.client.mailboxCreate(name));
    return created.path;
  }

  async close(): Promise<void> {
    await this.client.logout().catch(() => this.client.close());
  }

  private refused(reason: string): SendFailure {
    return new SendFailure('not_sent', reason, this.refusals.take() ?? 'no reply text');
  }

  private async run<T>(command: () => Promise<T>): Promise<T> {
    try {
      return await command();
    } catch (error) {
      throw classifyImapError(error);
    }
  }
}
