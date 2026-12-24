import { randomUUID } from 'node:crypto';
import type { MailboxSecret } from '@leadoko/application-generic/mailboxes/mailbox-secret';
import { parseHeaderBlock, toInboundHeaders } from '@leadoko/application-generic/reading/headers';
import type { InboundEvents } from '@leadoko/application-generic/reading/inbound-intake';
import type { InboundReceivedJob } from '@leadoko/application-generic/reading/read-jobs';
import type {
  FetchedMessage,
  MailReader,
  ReadContext,
  ReadPage,
} from '@leadoko/application-generic/reading/readers/reader';
import type { SendingMailbox } from '@leadoko/application-generic/sending/adapters/adapter';

// Shared by the reading tests (unit and e2e): a read context and a loop that drives a reader like the read service.

// When the test mailbox was connected, unless a test says otherwise.
export const FIRST_READ_SINCE = new Date('2026-11-02T08:00:00Z');

export function readContext(
  mailbox: SendingMailbox,
  sync: ReadContext['sync'] = {},
  options: { secret?: MailboxSecret; limit?: number; firstReadSince?: Date } = {}
): ReadContext & { seen: number } {
  const context = {
    mailbox,
    sync,
    firstReadSince: options.firstReadSince ?? FIRST_READ_SINCE,
    seen: 0,
    openSecret: () => {
      if (!options.secret) throw new Error('This mailbox has no secret');
      return options.secret;
    },
    saveSecret: async () => {},
    reloadSecret: async () => context.openSecret(),
    remaining: () => (options.limit ?? 200) - context.seen,
  };
  return context;
}

/** Every page a reader yields, counting messages against the context's limit as the read service does. */
export async function readAll(reader: MailReader, context: ReadContext & { seen: number }): Promise<ReadPage[]> {
  const pages: ReadPage[] = [];
  for await (const page of reader.read(context)) {
    pages.push(page);
    context.seen += page.messages.length;
  }
  return pages;
}

/** A page a scripted reader yields: these messages, this marker, fixed bounce and reply text. */
export function scriptedPage(
  messages: FetchedMessage[],
  marker: ReadPage['marker'],
  text: { bounce?: string; reply?: string } = {}
): ReadPage {
  return {
    messages,
    marker,
    bounceText: async () => text.bounce,
    replyText: async () => text.reply,
  };
}

/** A fetched message from a raw header block, as a reader would hand it over. */
export function fetchedFrom(raw: string, overrides: Partial<FetchedMessage> = {}): FetchedMessage {
  return {
    providerMessageId: randomUUID(),
    placement: 'inbox',
    headers: toInboundHeaders(parseHeaderBlock(raw)),
    receivedAt: new Date('2026-11-02T10:00:00Z'),
    ...overrides,
  };
}

/** Yields the next scripted run's pages, or throws the scripted failure. */
export class ScriptedReader implements MailReader {
  readonly runs: (ReadPage[] | Error)[] = [];

  async *read(): AsyncGenerator<ReadPage, void, undefined> {
    const run = this.runs.shift() ?? [];
    if (run instanceof Error) throw run;
    yield* run;
  }
}

/** Records every inbound.received; can be told to fail once, like a queue that went away. */
export class RecordingEvents implements InboundEvents {
  readonly announced: InboundReceivedJob[] = [];
  failNext = false;

  async announce(job: InboundReceivedJob): Promise<void> {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('Valkey went away');
    }
    this.announced.push(job);
  }
}
