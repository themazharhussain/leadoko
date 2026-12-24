import type { SyncMarker } from '../../mailboxes/mailbox.schema.js';
import { connectionKind, type SendContext, type SendingMailbox } from '../../sending/adapters/adapter.js';
import type { InboundHeaders } from '../headers.js';
import type { InboundPlacement } from '../placement.js';

// One interface for reading new mail, whichever way a mailbox was connected (docs/reading.md, Providers). Readers
// only talk to the provider; deciding what is ours, storing it and moving the marker are the read service's job.

/** A new message, as headers only. Its body has not been downloaded. */
export type FetchedMessage = {
  providerMessageId: string;
  placement: InboundPlacement;
  headers: InboundHeaders;
  receivedAt: Date;
  threadId?: string;
  // Gmail sizeEstimate; decides whether a possible bounce is small enough to scan.
  sizeBytes?: number;
  imap?: { folder: string; uid: number };
};

/** The marker fields a reader may move. */
export type MarkerPatch = Partial<
  Pick<SyncMarker, 'gmailHistoryId' | 'graphInboxLink' | 'graphJunkLink' | 'imapInbox' | 'imapJunk'>
>;

/**
 * One batch of new messages and the marker that is true once they are handled. The service stores the batch first
 * and only then the marker, so a crash reads the batch again instead of skipping it.
 */
export type ReadPage = {
  messages: FetchedMessage[];
  marker: MarkerPatch;
  // Set when the marker was (re)started from now without reading: a first run that found nothing since the mailbox was
  // connected, or a marker the provider dropped.
  restarted?: 'first_run' | 'marker_expired' | 'uid_validity_changed' | 'folder_changed';
  // Called only for a message the headers already tie to us. Each returns at most a size-capped slice.
  bounceText(message: FetchedMessage): Promise<string | undefined>;
  replyText(message: FetchedMessage): Promise<string | undefined>;
};

export type ReadContext = Pick<SendContext, 'openSecret' | 'saveSecret' | 'reloadSecret'> & {
  mailbox: SendingMailbox;
  sync: Partial<SyncMarker>;
  // A folder with no marker yet is read from here (sync-marker.ts firstReadSince), not from now.
  firstReadSince: Date;
  // Messages this run may still read; a reader asks for no more than this per page.
  remaining: () => number;
};

export type MailReader = {
  /** New messages since the stored marker, page by page. Throws a SendFailure when the provider refuses. */
  read(context: ReadContext): AsyncGenerator<ReadPage, void, undefined>;
};

export type MailReaders = { imap: MailReader; gmailApi: MailReader; graph: MailReader };

/** The reader for how this mailbox was connected: the same choice sending makes. */
export function pickReader(readers: MailReaders, mailbox: Pick<SendingMailbox, 'provider' | 'auth'>): MailReader {
  const kind = connectionKind(mailbox);
  return kind === 'password' ? readers.imap : readers[kind];
}
