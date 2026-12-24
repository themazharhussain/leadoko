import { connectionKind, type SendingMailbox } from '../../sending/adapters/adapter.js';
import { WARMUP_FOLDER_NAME } from '../../warmup/shared/limits.js';
import type { ReadContext } from '../readers/reader.js';

// One interface for what a seed does to a warm-up email it received (docs/reading.md, Seed actions), whichever way
// its mailbox was connected. Each action touches only the one message named by the target, and only after checking
// it still carries our token. Deciding what to do and when, and recording it, is the seed action service's job.

/** The one warm-up email to act on, as reading stored it. */
export type ActionTarget = {
  providerMessageId: string;
  // Its X-Ref-Code: a message naming any other token is never touched.
  warmupToken: string;
  messageId?: string;
  // IMAP only: where it was last seen. UIDs change whenever a message moves folder.
  imapFolder?: string;
  imapUid?: number;
  // Where filing puts it: a topic folder in this mailbox's own words (docs/warmup-patterns.md, Topic folders).
  folderName?: string;
};

/** The folder a warm-up email is filed into: its topic folder, or the plain warm-up folder for older emails. */
export function folderNameOf(target: ActionTarget): string {
  return target.folderName ?? WARMUP_FOLDER_NAME;
}

/**
 * done: we changed it. already_done: it was already that way. not_found: it is gone or somewhere we leave alone
 * (deleted, moved by the person), which is never an error. skipped: this provider has no such thing, so nothing was
 * asked of it (a star over IMAP).
 */
export type ActionOutcome = {
  result: 'done' | 'already_done' | 'not_found' | 'skipped';
  // IMAP only: where the message is now, so the next action finds it without searching.
  imap?: { folder: string; uid?: number };
};

export type ActionContext = Pick<ReadContext, 'openSecret' | 'saveSecret' | 'reloadSecret'> & {
  mailbox: SendingMailbox;
};

export type MailActions = {
  /** Out of spam into the inbox. Throws a SendFailure when the provider refuses. */
  rescue(context: ActionContext, target: ActionTarget): Promise<ActionOutcome>;
  /** Marked as read (opened). */
  markRead(context: ActionContext, target: ActionTarget): Promise<ActionOutcome>;
  /** From the inbox into the warm-up folder, created the first time it is needed. */
  file(context: ActionContext, target: ActionTarget): Promise<ActionOutcome>;
  /** Marked important: Gmail's IMPORTANT label, Outlook's high importance, IMAP's \Flagged. */
  markImportant(context: ActionContext, target: ActionTarget): Promise<ActionOutcome>;
  /** Starred: Gmail's STARRED label, Outlook's follow-up flag. IMAP has one flag, used by important, so it skips. */
  star(context: ActionContext, target: ActionTarget): Promise<ActionOutcome>;
  /**
   * To the bin, wherever it is now (docs/warmup-patterns.md, Spread deletion): Gmail's trash, Outlook's Deleted
   * Items, IMAP's Trash folder. Never deleted for good; an IMAP server without a Trash folder is skipped.
   */
  bin(context: ActionContext, target: ActionTarget): Promise<ActionOutcome>;
};

export type MailActionSets = { imap: MailActions; gmailApi: MailActions; graph: MailActions };

/** The actions for how this mailbox was connected: the same choice reading and sending make. */
export function pickActions(sets: MailActionSets, mailbox: Pick<SendingMailbox, 'provider' | 'auth'>): MailActions {
  const kind = connectionKind(mailbox);
  return kind === 'password' ? sets.imap : sets[kind];
}

/** A provider's copy of our hidden header. Missing is trusted (the id was checked when read); another token is not. */
export function isOtherMessage(refCode: string | undefined, target: ActionTarget): boolean {
  return refCode !== undefined && refCode.trim() !== target.warmupToken;
}
