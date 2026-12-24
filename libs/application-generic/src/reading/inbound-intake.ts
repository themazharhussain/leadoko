import { Inject, Injectable } from '@nestjs/common';
import { isUnsubscribeSubject } from '../leads/opt-out-reply.js';
import { MAX_REFERENCES } from '../sending/outbound-email.js';
import { maskedBounceReport } from './bounce-ai-prompt.js';
import { bounceReportText, classifyBounce } from './bounce-cause.js';
import { idsInBounce, makeExcerpt } from './excerpt.js';
import { InboundMessagesService, type NewInbound, type OurEmail } from './inbound-messages.service.js';
import { WARMUP_INBOUND_KEEP_DAYS } from './limits.js';
import type { BounceCauseJob, InboundReceivedJob } from './read-jobs.js';
import type { FetchedMessage, ReadPage } from './readers/reader.js';
import { decideRelevance, isAutoReplyText, type Relevance, type Screening, screenMessage } from './relevance.js';

// One page of new messages in, only ours stored (docs/reading.md, What is ours). Anything else is dropped here
// without a trace: no record, no log line naming it, only a count.

export const INBOUND_EVENTS = Symbol('INBOUND_EVENTS');

/** Queues inbound.received for a stored message. The real one is a BullMQ queue; tests record the calls. */
export type InboundEvents = { announce(job: InboundReceivedJob): Promise<void> };

export const BOUNCE_CAUSE_JOBS = Symbol('BOUNCE_CAUSE_JOBS');

/** Queues bounce.classify for a bounce the word lists could not place; does nothing while BOUNCE_AI is off. */
export type BounceCauseJobs = { ask(job: BounceCauseJob): Promise<void> };

export type IntakeMailbox = { id: string; workspaceId: string; address: string };
export type IntakeCounts = { seen: number; relevant: number; stored: number };

type Candidate = { message: FetchedMessage; screening: Screening };
type Evidence = {
  tokens: Set<string>;
  ours: Map<string, OurEmail>;
  bounceIds: Map<FetchedMessage, string[]>;
  bounceTexts: Map<FetchedMessage, string>;
};

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class InboundIntake {
  constructor(
    private readonly store: InboundMessagesService,
    @Inject(INBOUND_EVENTS) private readonly events: InboundEvents,
    @Inject(BOUNCE_CAUSE_JOBS) private readonly bounceCauses: BounceCauseJobs
  ) {}

  async handle(mailbox: IntakeMailbox, page: ReadPage): Promise<IntakeCounts> {
    const counts: IntakeCounts = { seen: page.messages.length, relevant: 0, stored: 0 };
    const candidates = await this.freshCandidates(mailbox, page.messages);
    if (candidates.length === 0) return counts;

    const evidence = await this.gatherEvidence(mailbox, page, candidates);
    for (const { message, screening } of candidates) {
      const relevance = decideRelevance(message.headers, screening, {
        knownTokens: evidence.tokens,
        ourMessageIds: new Set(evidence.ours.keys()),
        bounceIds: evidence.bounceIds.get(message) ?? [],
      });
      if (!relevance) continue;
      counts.relevant += 1;
      await this.keep(mailbox, page, message, relevance, evidence);
      counts.stored += 1;
    }
    return counts;
  }

  // Headers-only screening, then anything already stored and announced is left alone.
  private async freshCandidates(mailbox: IntakeMailbox, messages: FetchedMessage[]): Promise<Candidate[]> {
    const screened: Candidate[] = [];
    for (const message of messages) {
      const screening = screenMessage(message.headers, mailbox.address);
      if (screening) screened.push({ message, screening });
    }
    const done = await this.store.announcedIds(
      mailbox.workspaceId,
      mailbox.id,
      screened.map((candidate) => candidate.message.providerMessageId)
    );
    return screened.filter((candidate) => !done.has(candidate.message.providerMessageId));
  }

  private async gatherEvidence(mailbox: IntakeMailbox, page: ReadPage, candidates: Candidate[]): Promise<Evidence> {
    const refCodes = candidates.flatMap((candidate) => candidate.screening.refCode ?? []);
    const tokens = await this.store.warmupTokensFor(mailbox.id, refCodes);
    const threadIds = candidates.flatMap((candidate) => candidate.screening.threadIds);
    const ours = await this.store.ourEmails(mailbox.workspaceId, threadIds);

    // A bounce that names none of our ids in its headers is opened, a capped slice only, to find the one it quotes.
    const bounceIds = new Map<FetchedMessage, string[]>();
    const bounceTexts = new Map<FetchedMessage, string>();
    for (const { message, screening } of candidates) {
      if (!screening.mayBeBounce || screening.threadIds.some((id) => ours.has(id))) continue;
      const text = (await page.bounceText(message)) ?? '';
      bounceIds.set(message, idsInBounce(text));
      bounceTexts.set(message, text);
    }
    const quoted = [...bounceIds.values()].flat().filter((id) => !ours.has(id));
    for (const [id, email] of await this.store.ourEmails(mailbox.workspaceId, quoted)) ours.set(id, email);
    return { tokens, ours, bounceIds, bounceTexts };
  }

  private async keep(
    mailbox: IntakeMailbox,
    page: ReadPage,
    message: FetchedMessage,
    relevance: Relevance,
    evidence: Evidence
  ): Promise<void> {
    const record = inboundRecord(mailbox, message, relevance, evidence.ours);
    // Only a person's reply keeps any body text, and only a short excerpt of their own words.
    if (relevance.kind === 'reply') {
      record.excerpt = makeExcerpt((await page.replyText(message)) ?? '');
      // An out-of-office without the headers or subject that say so is still a machine: it never stops a sequence.
      if (isAutoReplyText(record.excerpt)) {
        record.kind = 'auto_reply';
        record.excerpt = undefined;
      }
      // A mail app's Unsubscribe button emails "unsubscribe" in the subject, often with no words of its own.
      if (record.kind === 'reply' && isUnsubscribeSubject(message.headers.subject)) record.excerpt = 'unsubscribe';
    }
    // A bounce keeps only its cause, never its text (docs/reading.md, Bounce cause).
    const bounceText = relevance.kind === 'bounce' ? await this.bounceTextOf(page, message, evidence) : null;
    if (bounceText) {
      record.bounceCause = classifyBounce(bounceText);
      record.bounceCauseSource = 'rules';
    }
    const inboundId = await this.store.store(record);
    if (bounceText && record.bounceCause === 'other') await this.askBounceCause(mailbox, inboundId, bounceText);
    if (relevance.kind === 'warmup_received') await this.store.recordWarmupPlacement(relevance.token, record.placement);
    await this.events.announce({ workspaceId: mailbox.workspaceId, inboundId });
    await this.store.markAnnounced(mailbox.workspaceId, inboundId);
  }

  private async bounceTextOf(page: ReadPage, message: FetchedMessage, evidence: Evidence): Promise<string | null> {
    const text = evidence.bounceTexts.get(message) ?? (await page.bounceText(message));
    return text || null;
  }

  // Only the masked report travels in the job; the quoted original and the bounce's headers never leave here.
  private async askBounceCause(mailbox: IntakeMailbox, inboundId: string, bounceText: string): Promise<void> {
    const report = maskedBounceReport(bounceReportText(bounceText));
    if (!report) return;
    await this.bounceCauses.ask({ workspaceId: mailbox.workspaceId, inboundId, report });
  }
}

/** The record for one relevant message: ids, placement, sender address, and the link to our email or token. */
export function inboundRecord(
  mailbox: IntakeMailbox,
  message: FetchedMessage,
  relevance: Relevance,
  ours: Map<string, OurEmail>
): NewInbound {
  const { headers } = message;
  const matched = relevance.kind === 'warmup_received' ? undefined : ours.get(relevance.matchedMessageId);
  return {
    workspaceId: mailbox.workspaceId,
    mailboxId: mailbox.id,
    kind: relevance.kind,
    providerMessageId: message.providerMessageId,
    messageId: headers.messageId,
    threadId: message.threadId,
    references: headers.references.length ? headers.references.slice(-MAX_REFERENCES) : undefined,
    placement: message.placement,
    receivedAt: message.receivedAt,
    fromAddress: headers.from,
    outboundId: matched?.id,
    outboundKey: matched?.key,
    matchedMessageId: relevance.kind === 'warmup_received' ? undefined : relevance.matchedMessageId,
    warmupToken: relevance.kind === 'warmup_received' ? relevance.token : undefined,
    imapFolder: message.imap?.folder,
    imapUid: message.imap?.uid,
    expiresAt:
      relevance.kind === 'warmup_received'
        ? new Date(message.receivedAt.getTime() + WARMUP_INBOUND_KEEP_DAYS * DAY_MS)
        : undefined,
  };
}
